/**
 * fuzz spec 的共用夹具 —— 把对局搜猎里逐字重复的四段样板收到一处。
 *
 * ## 为什么值得收
 *
 * `src/core/fuzz/` 下十几份 spec 各自抄了同一套「保存世界」:
 * 复位内存 localStorage / 清待写队列(模块级状态:上一个用例的写盘会从 `getItem` 抢先读到)/
 * 清存档 / 读档闸归位 / 按导入路径落分片 / 合法信封 / 导入后逐店修形。它们与具体被测对象无关,
 * 却决定了每个文件的前置是否一致 —— 一处改了复位顺序,另一处仍在按旧前提造数据,就是测试侧的两本账。
 *
 * 判据性内容不进来:坏形状生成器、断言、错误文案、阈值与种子都留在各文件的题目里。
 */
import { vi } from "vite-plus/test";
import { bootStores, installStorage, resetPinia } from "@/test/specKit";
import { resetSaveReader } from "@/core/singleWriter";
import { importSaveText } from "@/core/save";
import { clearAllSave, dropPendingWrites, persistConfig } from "@/utils/storage";

/** 一份干净的保存世界:内存 localStorage + 空待写队列 + 无存档 + 读档闸归位 */
export function resetSaveWorld(): void {
  vi.unstubAllGlobals();
  installStorage();
  dropPendingWrites();
  clearAllSave();
  resetSaveReader();
}

/** 干净保存世界 + 干净 pinia(在内存里直接造 store 的那类用例) */
export function resetSaveWorldAndPinia(): void {
  resetSaveWorld();
  resetPinia();
}

/** 干净保存世界 + 真 pinia(每个用例都从「盘上水合」开始的那类用例) */
export function bootFreshWorld(): void {
  resetSaveWorld();
  bootStores();
}

/** 把一份分片按导入路径的形态写进存储(persist 插件随后会水合它) */
export function seedSlice(id: string, slice: unknown): void {
  localStorage.setItem(persistConfig(id).key, JSON.stringify(slice));
}

/** 与 `exportSaveSnapshot()` 同形状的合法导入信封 */
function saveEnvelope(data: Record<string, unknown>): string {
  return JSON.stringify({ game: "xuanshu", version: 2, exportedAt: Date.now(), data });
}

/**
 * 真实导入链路:信封 → `importSaveText` 落盘 → 重建 store 水合。
 *
 * 导入错误原样返回,由调用方断言 —— 拒绝文案与「这份档该不该通过」是各文件的判据。
 */
export function importSaveAndBoot(data: Record<string, unknown>): string | null {
  const err = importSaveText(saveEnvelope(data));
  bootStores();
  return err;
}
