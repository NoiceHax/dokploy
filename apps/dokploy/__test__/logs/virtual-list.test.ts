import { expect, test } from "vitest";
import {
	buildRowOffsets,
	DEFAULT_OVERSCAN,
	ESTIMATED_LOG_LINE_HEIGHT,
	findRowAtOffset,
	getVisibleRange,
} from "@/components/dashboard/docker/logs/virtual-list";

const VIEWPORT_HEIGHT = 720;

test("estimates the height of the rows that were never measured", () => {
	expect(buildRowOffsets(3, [])).toEqual([
		0,
		ESTIMATED_LOG_LINE_HEIGHT,
		ESTIMATED_LOG_LINE_HEIGHT * 2,
		ESTIMATED_LOG_LINE_HEIGHT * 3,
	]);

	expect(buildRowOffsets(0, [])).toEqual([0]);
});

test("uses the measured height when a row was already rendered", () => {
	expect(buildRowOffsets(3, [40, 60])).toEqual([
		0,
		40,
		100,
		100 + ESTIMATED_LOG_LINE_HEIGHT,
	]);
});

test("finds the row rendered at a given scroll offset", () => {
	const offsets = buildRowOffsets(4, [10, 20, 30, 40]);

	expect(findRowAtOffset(offsets, 0)).toBe(0);
	expect(findRowAtOffset(offsets, 9)).toBe(0);
	expect(findRowAtOffset(offsets, 10)).toBe(1);
	expect(findRowAtOffset(offsets, 59)).toBe(2);
	expect(findRowAtOffset(offsets, 60)).toBe(3);
	expect(findRowAtOffset(offsets, 10_000)).toBe(3);
});

test("only renders a window of a huge log file (#4663)", () => {
	const lineCount = 40_000;
	const offsets = buildRowOffsets(lineCount, []);
	const { startIndex, endIndex, offsetTop, totalHeight } = getVisibleRange(
		offsets,
		0,
		VIEWPORT_HEIGHT,
	);

	const renderedRows = endIndex - startIndex + 1;
	const rowsPerViewport = VIEWPORT_HEIGHT / ESTIMATED_LOG_LINE_HEIGHT;

	expect(startIndex).toBe(0);
	expect(offsetTop).toBe(0);
	expect(totalHeight).toBe(lineCount * ESTIMATED_LOG_LINE_HEIGHT);
	expect(renderedRows).toBeLessThanOrEqual(
		rowsPerViewport + DEFAULT_OVERSCAN * 2,
	);
	expect(renderedRows).toBeLessThan(lineCount);
});

test("moves the window along with the scroll position", () => {
	const lineCount = 40_000;
	const offsets = buildRowOffsets(lineCount, []);
	const scrollTop = 10_000;
	const { startIndex, endIndex, offsetTop } = getVisibleRange(
		offsets,
		scrollTop,
		VIEWPORT_HEIGHT,
	);

	const firstVisibleRow = scrollTop / ESTIMATED_LOG_LINE_HEIGHT;

	expect(startIndex).toBe(firstVisibleRow - DEFAULT_OVERSCAN);
	expect(offsetTop).toBe(startIndex * ESTIMATED_LOG_LINE_HEIGHT);
	// The rows of the viewport are always inside the rendered window
	expect(endIndex).toBeGreaterThanOrEqual(
		(scrollTop + VIEWPORT_HEIGHT) / ESTIMATED_LOG_LINE_HEIGHT,
	);
});

test("clamps the window to the bounds of the list", () => {
	const offsets = buildRowOffsets(50, []);

	const bottom = getVisibleRange(offsets, 10_000, VIEWPORT_HEIGHT);
	expect(bottom.endIndex).toBe(49);

	const negativeScroll = getVisibleRange(offsets, -100, VIEWPORT_HEIGHT);
	expect(negativeScroll.startIndex).toBe(0);
	expect(negativeScroll.offsetTop).toBe(0);
});

test("renders nothing when there are no logs", () => {
	expect(getVisibleRange(buildRowOffsets(0, []), 0, VIEWPORT_HEIGHT)).toEqual({
		startIndex: 0,
		endIndex: -1,
		offsetTop: 0,
		totalHeight: 0,
	});
});
