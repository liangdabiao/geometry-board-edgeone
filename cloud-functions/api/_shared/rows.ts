// makers-pg 的 data 字段类型为 {},统一经此助手取出数组/单行
export function dataList<T>(result: { data?: unknown } | null | undefined): T[] {
	return ((result?.data ?? []) as T[]) ?? [];
}

export function firstRow<T>(result: { data?: unknown } | null | undefined): T | null {
	const list = dataList<T>(result);
	return list[0] ?? null;
}
