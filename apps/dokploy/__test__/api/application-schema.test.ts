import {
	apiSaveBuildType,
	apiSaveEnvironmentVariables,
} from "@dokploy/server/db/schema";
import { describe, expect, it } from "vitest";

describe("Application Schema - optional build type fields (#4724)", () => {
	it("should accept a dockerfile build without the fields of the other build types", () => {
		const result = apiSaveBuildType.safeParse({
			applicationId: "app-id",
			buildType: "dockerfile",
			dockerfile: "FROM node:24-alpine",
		});
		expect(result.success).toBe(true);
		if (result.success) {
			expect(result.data.herokuVersion).toBeUndefined();
			expect(result.data.railpackVersion).toBeUndefined();
		}
	});

	it("should accept a build type without any extra field", () => {
		const result = apiSaveBuildType.safeParse({
			applicationId: "app-id",
			buildType: "nixpacks",
		});
		expect(result.success).toBe(true);
	});

	it("should still accept the payload sent by the UI (backward compat)", () => {
		const result = apiSaveBuildType.safeParse({
			applicationId: "app-id",
			buildType: "railpack",
			dockerfile: null,
			dockerContextPath: null,
			dockerBuildStage: null,
			herokuVersion: null,
			publishDirectory: null,
			isStaticSpa: null,
			railpackVersion: "0.15.4",
		});
		expect(result.success).toBe(true);
		if (result.success) {
			expect(result.data.railpackVersion).toBe("0.15.4");
			expect(result.data.herokuVersion).toBeNull();
		}
	});

	it("should still require applicationId and buildType", () => {
		expect(apiSaveBuildType.safeParse({ buildType: "nixpacks" }).success).toBe(
			false,
		);
		expect(
			apiSaveBuildType.safeParse({ applicationId: "app-id" }).success,
		).toBe(false);
	});

	it("should still reject an unknown build type", () => {
		const result = apiSaveBuildType.safeParse({
			applicationId: "app-id",
			buildType: "unknown",
		});
		expect(result.success).toBe(false);
	});
});

describe("Application Schema - optional environment fields (#4724)", () => {
	it("should accept env without buildArgs, buildSecrets or createEnvFile", () => {
		const result = apiSaveEnvironmentVariables.safeParse({
			applicationId: "app-id",
			env: "NODE_ENV=production",
		});
		expect(result.success).toBe(true);
		if (result.success) {
			expect(result.data.buildArgs).toBeUndefined();
			expect(result.data.buildSecrets).toBeUndefined();
			expect(result.data.createEnvFile).toBeUndefined();
		}
	});

	it("should still accept the payload sent by the UI (backward compat)", () => {
		const result = apiSaveEnvironmentVariables.safeParse({
			applicationId: "app-id",
			env: "NODE_ENV=production",
			buildArgs: null,
			buildSecrets: null,
			createEnvFile: true,
		});
		expect(result.success).toBe(true);
		if (result.success) {
			expect(result.data.createEnvFile).toBe(true);
		}
	});

	it("should still require applicationId and env", () => {
		expect(
			apiSaveEnvironmentVariables.safeParse({ env: "NODE_ENV=production" })
				.success,
		).toBe(false);
		expect(
			apiSaveEnvironmentVariables.safeParse({ applicationId: "app-id" })
				.success,
		).toBe(false);
	});

	it("should still reject invalid types", () => {
		const result = apiSaveEnvironmentVariables.safeParse({
			applicationId: "app-id",
			env: "NODE_ENV=production",
			createEnvFile: "yes",
		});
		expect(result.success).toBe(false);
	});
});
