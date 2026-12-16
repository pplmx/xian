/**
 * 存档导出平台抽象 —— Web/Electron 走浏览器下载,Capacitor 原生端写 Documents。
 *
 * 背景:SettingsView 原把导出/导入整体用 `!Capacitor.isNativePlatform()` 藏起,
 * 因为 Capacitor WebView 没有 DownloadListener,`saveAs` 触发的下载在安卓上
 * 根本没着落。但存档只存本地、无法备份,卸载/清数据即永久丢失 —— 导出能力
 * 恰恰是移动端最需要的一环。原生端改用 @capacitor/filesystem 写 Documents:
 * 卸载前把 .save 文件导出,重装后经设置页导入恢复。
 */
import { Capacitor } from "@capacitor/core";
import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { saveAs } from "file-saver";
import { STORE_NAMES } from "@/utils/storage";
import { exportSaveSnapshot } from "./save";
import { notify } from "./notify";

function incompleteWarning(skipped: string[]): string | null {
  if (skipped.length === 0) return null;
  const names = skipped.map((id) => STORE_NAMES[id] ?? id).join("、");
  /*
   * 措辞覆盖两种缺片:读不出(坏 JSON)与关键分片形状不可用(game 缺失 /
   * player 只剩 null)。后者仍会带进备份(player 由读档修成默认角色),
   * 故不能说成「无法读取」—— 玩家该知道的是这份备份救不回那一块。
   */
  return `存档分片「${names}」不可用(读不出或形状不完整),这份备份不完整`;
}

/** 本机存档导出:按平台落到可被用户取走的地方；失败返回错误提示,成功返回 null（不完整导出返回 incomplete 警告） */
export async function exportSaveToDevice(): Promise<string | null> {
  const { text, skipped } = exportSaveSnapshot();
  const incomplete = incompleteWarning(skipped);
  if (Capacitor.isNativePlatform()) {
    try {
      // Documents 在部分 Android 上需运行时授权,先问一句,被拒就如实告知
      const perm = await Filesystem.requestPermissions();
      if (perm.publicStorage === "denied") return "存储权限被拒绝,无法导出存档";
      const stamp = new Date().toISOString().slice(0, 10);
      const file = `xuanshu-${stamp}.save`;
      await Filesystem.writeFile({
        path: `Export/${file}`,
        data: text,
        directory: Directory.Documents,
        encoding: Encoding.UTF8,
        // 首次导出时 Export/ 还不存在;recursive=false 会让写文件在父目录这步失败。
        recursive: true,
      });
      if (incomplete) {
        notify(`已导出到「文档/Export/${file}」,但${incomplete}`, "warn");
        return incomplete;
      }
      notify(`已导出到「文档/Export/${file}」`, "success");
      return null;
    } catch {
      // 写盘失败(存储不可用/权限异常)明确告知,不静默
      notify("存档导出失败,请检查存储空间后重试", "warn");
      return "导出失败";
    }
  }
  /*
   * Web 端靠 `saveAs`(Blob + a[download]) + **剪贴板兜底**。
   *
   * 下载本身不是处处都通:受限 WebView、应用内浏览器(taptap 也是其一)里
   * a[download] 常被**静默吞掉** —— 不抛错、也没文件,旧实现于是像点了空气。
   * 故在挂下载之外,一律把存档文本写进剪贴板:无论下载成不成,玩家都拿得走。
   * 提示语把这条退路讲明,不再假装「已导出」。
   *
   * 成功语义:真落盘的下载才算数(返回 null → 记账「上次导出」);
   * 只有剪贴板时返回提示(不记账 —— 文本躺在剪贴板里不算持久备份)。
   */
  const file = `xuanshu-${new Date().toISOString().slice(0, 10)}.save`;

  // 下载先行:它是唯一真正的落盘路径,不能被剪贴板的等待拖住
  // (有的 WebView 里 writeText 会弹权限询问而挂起,兜底不该卡住主路)。
  let downloaded = false;
  try {
    saveAs(new Blob([text], { type: "application/json" }), file);
    downloaded = true;
  } catch {
    /* 下载被拦,看剪贴板 */
  }

  // 剪贴板兜底:写它要有用户手势 + secure context,导出按钮的单击正好给足。
  // 剪贴板不可用(非安全上下文/被禁)不影响下载那条路;download 被静默吞掉时这里是唯一退路。
  let clipped = false;
  try {
    await navigator.clipboard.writeText(text);
    clipped = true;
  } catch {
    /* 剪贴板不可用,静默 —— 下载路还在 */
  }

  if (downloaded && clipped) {
    if (incomplete) {
      notify(`已导出「${file}」,但${incomplete}`, "warn");
      return incomplete;
    }
    notify(`已导出「${file}」(存档文本也已复制到剪贴板备用)`, "success");
    return null;
  }
  if (downloaded) {
    if (incomplete) {
      notify(`已导出「${file}」,但${incomplete}`, "warn");
      return incomplete;
    }
    notify(`已导出「${file}」`, "success");
    return null;
  }
  if (clipped) {
    const tail = incomplete ? `;但${incomplete}` : "";
    notify(
      `浏览器没能下载 —— 存档文本已复制到剪贴板,新建文本粘贴并另存为 .save 即可导入${tail}`,
      "warn",
    );
    if (incomplete) return incomplete;
    return "存档已复制到剪贴板";
  }
  notify("浏览器既不能下载也复制不了存档,请换一个浏览器打开后再导出", "warn");
  return "浏览器不支持导出";
}
