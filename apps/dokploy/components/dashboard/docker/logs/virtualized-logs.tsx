import type React from "react";
import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { cn } from "@/lib/utils";
import { TerminalLine } from "./terminal-line";
import type { LogLine } from "./utils";
import { buildRowOffsets, getVisibleRange } from "./virtual-list";

interface Props {
	logs: LogLine[];
	className?: string;
	noTimestamp?: boolean;
	searchTerm?: string;
	/** Rendered inside the scroll container while there are no logs. */
	placeholder?: React.ReactNode;
}

/**
 * Scrollable log terminal that only mounts the lines around the viewport.
 * Deployment/backup logs can contain tens of thousands of lines and rendering
 * every one of them freezes the browser (#4663).
 */
export const VirtualizedLogs = ({
	logs,
	className,
	noTimestamp,
	searchTerm,
	placeholder,
}: Props) => {
	const containerRef = useRef<HTMLDivElement>(null);
	const rowsRef = useRef(new Map<number, HTMLDivElement>());
	const heightsRef = useRef<number[]>([]);
	const widthRef = useRef(0);
	const [measureVersion, setMeasureVersion] = useState(0);
	const [scrollTop, setScrollTop] = useState(0);
	const [viewportHeight, setViewportHeight] = useState(0);
	const [autoScroll, setAutoScroll] = useState(true);

	const offsets = useMemo(
		() => buildRowOffsets(logs.length, heightsRef.current),
		[logs.length, measureVersion],
	);

	const { startIndex, endIndex, offsetTop, totalHeight } = useMemo(
		() => getVisibleRange(offsets, scrollTop, viewportHeight),
		[offsets, scrollTop, viewportHeight],
	);

	const registerRow = useCallback(
		(index: number, node: HTMLDivElement | null) => {
			if (node) {
				rowsRef.current.set(index, node);
			} else {
				rowsRef.current.delete(index);
			}
		},
		[],
	);

	const handleScroll = () => {
		const container = containerRef.current;
		if (!container) return;

		const { scrollTop: top, scrollHeight, clientHeight } = container;
		setScrollTop(top);
		setAutoScroll(Math.abs(scrollHeight - top - clientHeight) < 10);
	};

	// Drop stale measurements when the list shrinks (new run, filter change)
	useEffect(() => {
		if (heightsRef.current.length > logs.length) {
			heightsRef.current.length = logs.length;
			setMeasureVersion((version) => version + 1);
		}
	}, [logs.length]);

	useEffect(() => {
		const container = containerRef.current;
		if (!container) return;

		setViewportHeight(container.clientHeight);
		widthRef.current = container.clientWidth;

		const observer = new ResizeObserver(() => {
			setViewportHeight(container.clientHeight);

			// Lines wrap, so a width change invalidates every measured height
			if (widthRef.current !== container.clientWidth) {
				widthRef.current = container.clientWidth;
				heightsRef.current = [];
				setMeasureVersion((version) => version + 1);
			}
		});

		observer.observe(container);
		return () => observer.disconnect();
	}, []);

	// Replace the estimated heights with the real ones of the mounted rows
	useLayoutEffect(() => {
		let hasChanges = false;

		for (const [index, node] of rowsRef.current) {
			const height = node.offsetHeight;
			if (height > 0 && heightsRef.current[index] !== height) {
				heightsRef.current[index] = height;
				hasChanges = true;
			}
		}

		if (hasChanges) {
			setMeasureVersion((version) => version + 1);
		}
	});

	useLayoutEffect(() => {
		const container = containerRef.current;
		if (!autoScroll || !container) return;

		container.scrollTop = container.scrollHeight;
	});

	const visibleLogs = logs.slice(startIndex, endIndex + 1);

	return (
		<div
			ref={containerRef}
			onScroll={handleScroll}
			className={cn(
				"h-[720px] overflow-y-auto space-y-0 border p-4 rounded custom-logs-scrollbar",
				className,
			)}
		>
			{logs.length > 0 ? (
				<div className="relative w-full" style={{ height: totalHeight }}>
					<div
						className="absolute left-0 top-0 w-full"
						style={{ transform: `translateY(${offsetTop}px)` }}
					>
						{visibleLogs.map((log: LogLine, index: number) => (
							<div
								key={`${log.rawTimestamp ?? ""}-${startIndex + index}`}
								ref={(node) => {
									registerRow(startIndex + index, node);
								}}
							>
								<TerminalLine
									log={log}
									noTimestamp={noTimestamp}
									searchTerm={searchTerm}
								/>
							</div>
						))}
					</div>
				</div>
			) : (
				placeholder
			)}
		</div>
	);
};
