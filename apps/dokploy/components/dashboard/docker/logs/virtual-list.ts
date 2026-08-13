/**
 * Windowing helpers shared by the log viewers. Log files can easily reach tens
 * of thousands of lines, so only the rows inside (and around) the viewport get
 * rendered instead of mounting one `TerminalLine` per line.
 */

/** Height (px) assumed for rows that have not been measured yet. */
export const ESTIMATED_LOG_LINE_HEIGHT = 20;

/** Rows rendered above and below the viewport to avoid blank gaps on scroll. */
export const DEFAULT_OVERSCAN = 10;

export interface VisibleRange {
	/** First row to render (inclusive). */
	startIndex: number;
	/** Last row to render (inclusive), `-1` when there is nothing to render. */
	endIndex: number;
	/** Distance (px) between the top of the list and the first rendered row. */
	offsetTop: number;
	/** Height (px) of the whole list, used to size the scroll spacer. */
	totalHeight: number;
}

/**
 * Builds the cumulative top offset of every row. The result has `rowCount + 1`
 * entries, the last one being the total height of the list. Rows without a
 * measured height fall back to `ESTIMATED_LOG_LINE_HEIGHT`.
 */
export const buildRowOffsets = (
	rowCount: number,
	heights: number[],
): number[] => {
	const offsets: number[] = new Array(Math.max(rowCount, 0) + 1);
	offsets[0] = 0;

	for (let index = 0; index < rowCount; index++) {
		const height = heights[index];
		offsets[index + 1] =
			(offsets[index] ?? 0) +
			(height && height > 0 ? height : ESTIMATED_LOG_LINE_HEIGHT);
	}

	return offsets;
};

/** Index of the last row whose top offset is lower than or equal to `offset`. */
export const findRowAtOffset = (offsets: number[], offset: number): number => {
	let low = 0;
	let high = offsets.length - 2;

	while (low < high) {
		const middle = Math.ceil((low + high) / 2);
		if ((offsets[middle] ?? 0) <= offset) {
			low = middle;
		} else {
			high = middle - 1;
		}
	}

	return Math.max(low, 0);
};

/** Rows that have to be rendered for the current scroll position. */
export const getVisibleRange = (
	offsets: number[],
	scrollTop: number,
	viewportHeight: number,
	overscan: number = DEFAULT_OVERSCAN,
): VisibleRange => {
	const rowCount = offsets.length - 1;

	if (rowCount <= 0) {
		return { startIndex: 0, endIndex: -1, offsetTop: 0, totalHeight: 0 };
	}

	const totalHeight = offsets[rowCount] ?? 0;
	const top = Math.min(Math.max(scrollTop, 0), totalHeight);
	const bottom = top + Math.max(viewportHeight, 0);

	const startIndex = Math.max(findRowAtOffset(offsets, top) - overscan, 0);
	const endIndex = Math.min(
		findRowAtOffset(offsets, bottom) + overscan,
		rowCount - 1,
	);

	return {
		startIndex,
		endIndex,
		offsetTop: offsets[startIndex] ?? 0,
		totalHeight,
	};
};
