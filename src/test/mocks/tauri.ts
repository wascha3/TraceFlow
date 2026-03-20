// Shared mock for all Tauri modules
export const invoke = vi.fn().mockResolvedValue(undefined);
export const listen = vi.fn().mockResolvedValue(() => {});
export const emit = vi.fn().mockResolvedValue(undefined);
export const open = vi.fn().mockResolvedValue(null);
export const readDir = vi.fn().mockResolvedValue([]);
export const readTextFile = vi.fn().mockResolvedValue("");
export const writeTextFile = vi.fn().mockResolvedValue(undefined);
export const mkdir = vi.fn().mockResolvedValue(undefined);
export const remove = vi.fn().mockResolvedValue(undefined);
export const exists = vi.fn().mockResolvedValue(false);
