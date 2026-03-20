export const readDir = vi.fn().mockResolvedValue([]);
export const readTextFile = vi.fn().mockResolvedValue("");
export const writeTextFile = vi.fn().mockResolvedValue(undefined);
export const mkdir = vi.fn().mockResolvedValue(undefined);
export const remove = vi.fn().mockResolvedValue(undefined);
export const exists = vi.fn().mockResolvedValue(false);
export const BaseDirectory = { AppData: 1, Home: 2, Document: 3 };
