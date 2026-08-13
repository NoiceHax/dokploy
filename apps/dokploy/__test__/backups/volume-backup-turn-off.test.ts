import { spawnSync } from "node:child_process";
import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { findVolumeBackupById } from "@dokploy/server/services/volume-backups";
import { backupVolume } from "@dokploy/server/utils/volume-backups/backup";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@dokploy/server/services/destination", () => ({
	findDestinationById: vi.fn().mockResolvedValue({
		destinationId: "destination-id",
		accessKey: "access-key",
		secretAccessKey: "secret-access-key",
		bucket: "bucket",
		region: "us-east-1",
		endpoint: "https://s3.example.com",
		provider: "AWS",
		additionalFlags: [],
	}),
}));

vi.mock("@dokploy/server/services/compose", () => ({
	findComposeById: vi.fn().mockResolvedValue({
		composeId: "compose-id",
		appName: "my-compose",
		composeType: "docker-compose",
		serverId: null,
	}),
}));

const volumeBackup = {
	volumeBackupId: "volume-backup-id",
	appName: "my-compose-volume-backup",
	name: "data backup",
	volumeName: "my-volume",
	prefix: "",
	serviceType: "compose",
	serviceName: "db",
	turnOff: true,
	destinationId: "destination-id",
	compose: {
		composeId: "compose-id",
		appName: "my-compose",
		serverId: null,
	},
} as unknown as Awaited<ReturnType<typeof findVolumeBackupById>>;

// `paths()` is derived from process.cwd() outside production, so running the
// generated script against a throwaway cwd keeps the lock file and the tar
// directory out of the repository.
const workDir = mkdtempSync(path.join(tmpdir(), "dokploy-volume-backup-"));
const binDir = path.join(workDir, "bin");
const dockerLog = path.join(workDir, "docker.log");
const originalCwd = process.cwd();

// Docker/rclone stubs: they record every invocation so the test can assert
// which steps of the backup pipeline actually ran.
const stubs: Record<string, string> = {
	docker: `#!/bin/sh
printf '%s\\n' "$*" >> "$DOCKER_LOG"
case "$1" in
	run)
		if [ "$DOCKER_RUN_FAILS" = "1" ]; then
			echo "docker: Error response from daemon: TLS handshake timeout" >&2
			exit 1
		fi
		;;
	ps)
		echo "container123"
		;;
esac
exit 0
`,
	rclone: `#!/bin/sh
printf 'rclone %s\\n' "$*" >> "$DOCKER_LOG"
exit 0
`,
};

beforeAll(() => {
	mkdirSync(binDir, { recursive: true });
	for (const [name, script] of Object.entries(stubs)) {
		const stubPath = path.join(binDir, name);
		writeFileSync(stubPath, script);
		chmodSync(stubPath, 0o755);
	}
	process.chdir(workDir);
	mkdirSync(
		path.join(workDir, ".docker", "volume-backups", volumeBackup.appName),
		{
			recursive: true,
		},
	);
});

afterAll(() => {
	process.chdir(originalCwd);
	rmSync(workDir, { recursive: true, force: true });
});

const runScript = (script: string, env: Record<string, string> = {}) => {
	rmSync(dockerLog, { force: true });
	const result = spawnSync("/bin/sh", ["-c", script], {
		encoding: "utf8",
		env: {
			...process.env,
			PATH: `${binDir}:${process.env.PATH}`,
			DOCKER_LOG: dockerLog,
			...env,
		},
	});
	const calls = existsSync(dockerLog)
		? readFileSync(dockerLog, "utf8").trim().split("\n").filter(Boolean)
		: [];
	return { status: result.status, calls };
};

// The backup file name carries a timestamp generated while building the
// command, so it has to be read back from the script to pre-create the tar the
// happy path uploads and then removes.
const getBackupFileName = (script: string) => {
	const match = script.match(/Backup file name: (.+)"/);
	if (!match?.[1]) throw new Error("backup file name not found in script");
	return match[1];
};

describe("volume backup with turn off container (#4263)", () => {
	it("always reaches the start command, even when a step fails", async () => {
		const script = (await backupVolume(volumeBackup)) as string;

		expect(script).toContain("trap cleanup EXIT");
		expect(script).toMatch(/start_service\(\)[\s\S]*docker start \$ID/);
		expect(script).toMatch(/cleanup\(\)[\s\S]*start_service/);
	});

	describe.skipIf(!existsSync("/bin/sh"))(
		"executed against docker stubs",
		() => {
			it("restarts the container when the backup fails mid-run", async () => {
				const script = (await backupVolume(volumeBackup)) as string;

				const { status, calls } = runScript(script, { DOCKER_RUN_FAILS: "1" });

				expect(status).not.toBe(0);
				expect(calls).toContain("stop container123");
				expect(calls).toContain("start container123");
				expect(calls.some((call) => call.startsWith("rclone "))).toBe(false);
			});

			it("starts the container once on a successful backup", async () => {
				const script = (await backupVolume(volumeBackup)) as string;
				writeFileSync(
					path.join(
						workDir,
						".docker",
						"volume-backups",
						volumeBackup.appName,
						getBackupFileName(script),
					),
					"",
				);

				const { status, calls } = runScript(script);

				expect(status).toBe(0);
				expect(
					calls.filter((call) => call === "start container123"),
				).toHaveLength(1);
				expect(calls.indexOf("start container123")).toBeLessThan(
					calls.findIndex((call) => call.startsWith("rclone ")),
				);
			});
		},
	);
});
