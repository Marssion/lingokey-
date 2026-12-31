import { useState } from 'react';
import { Check, CheckCircle2, Copy, Download, FileCode2, Terminal, XCircle } from 'lucide-react';
import { MAC_SWIFT_FILES } from '../data/presets';

export function downloadMacSourceBundle() {
  const sections = MAC_SWIFT_FILES.map((file) => {
    const marker = `EOF_${file.filename.replace(/[^A-Za-z0-9]/g, '_')}`;
    return `cat <<'${marker}' > "LingoKeyMac/${file.path}"\n${file.content}\n${marker}`;
  }).join('\n\n');

  const script = `#!/bin/bash
set -e
mkdir -p LingoKeyMac/Sources
${sections}
chmod +x LingoKeyMac/build_mac_app.sh
echo "已生成 LingoKeyMac 完整 SwiftPM 工程！"
echo "下一步请执行："
echo "  cd LingoKeyMac && ./build_mac_app.sh"
`;

  const blob = new Blob([script], { type: 'text/x-shellscript;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'setup-lingokey-mac-overlay.sh';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function MacSourceView() {
  const [activeFile, setActiveFile] = useState(MAC_SWIFT_FILES[0].filename);
  const [copied, setCopied] = useState(false);

  const currentFile =
    MAC_SWIFT_FILES.find((f) => f.filename === activeFile) ?? MAC_SWIFT_FILES[0];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(currentFile.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore clipboard failure
    }
  };

  const handleDownloadSingle = () => {
    const blob = new Blob([currentFile.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = currentFile.filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Mac 原生「Grammarly 风格悬浮角标 + 气泡卡片」客户端
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            默认「极速机器保底 + 并行大模型润色」双引擎架构，约 120ms 即可弹出可用英文建议并同步无感升级为地道表达；内置可视化偏好设置面板，原生支持本地 Ollama 与云端大模型，不替换现有拼音输入法。
          </p>
        </div>

        <button
          type="button"
          onClick={downloadMacSourceBundle}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#11A683] hover:bg-[#0E8E70] rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          下载 Mac 一键编译脚本 (.sh)
        </button>
      </div>

      {/* Architecture Comparison: Overlay Bubble vs System IME */}
      <section className="rounded-xl bg-white border border-slate-200/90 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100">
          <h2 className="text-sm font-semibold text-slate-900">
            架构评估：为什么「双引擎悬浮角标 + 可视化配置（推荐）」优于「重写系统输入法」
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-100">
          <div className="p-5 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              方案 A：双引擎 Grammarly 角标 + 可视化面板（当前源码）
            </div>
            <ul className="space-y-1.5 text-xs text-slate-600 leading-relaxed">
              <li>默认极速保底：中文多路机翻竞速 (~120ms)、英文原生拼写与中式英语规则 (0ms)，同时后台并行调用大模型无感润色。</li>
              <li>内置原生可视化设置窗口（⌘,）：支持一键扫描本地 Ollama 模型、切换星辰 / DeepSeek / 通义千问 / OpenAI / 自定义端点与实测延迟。</li>
              <li>微信 4.x / 飞书 / 企微等 Qt 聊天窗口自动显示角落「✨ 译」触发角标，点击或按 ⌥Space 即可识别替换。</li>
              <li>保留现有拼音输入法；卡片完整展示不截断，支持顶部原生拖拽不回弹与 Esc / ✕ / 点击外部三重关闭。</li>
            </ul>
          </div>

          <div className="p-5 space-y-2.5 bg-slate-50/50">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-700">
              <XCircle className="w-4 h-4 text-slate-400 shrink-0" />
              方案 B：从零开发系统级 InputMethodKit 输入法
            </div>
            <ul className="space-y-1.5 text-xs text-slate-500 leading-relaxed">
              <li>替换系统输入法后，需要自研或内嵌 Rime 拼音词库、双拼、模糊音，日常打字成本高。</li>
              <li>输入法进程权限受沙盒和 IMK 生命周期限制，排查跨应用兼容与卡顿调试周期长。</li>
              <li>仅适合极客重度定制 Rime 方案；对「边日常打字边学英文」场景投入产出比偏低。</li>
            </ul>
          </div>
        </div>
      </section>

      {/* 3-Step Terminal Build Guide */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          {
            step: '01. 下载并生成工程',
            desc: '点击上方按钮下载 setup-lingokey-mac-overlay.sh，在 Mac 终端执行 bash setup-lingokey-mac-overlay.sh。',
          },
          {
            step: '02. 一行编译 .app',
            desc: '进入目录执行 cd LingoKeyMac && ./build_mac_app.sh && open ./LingoKey.app，自动打包并启动菜单栏图标。',
          },
          {
            step: '03. 可视化配置模型 / Ollama',
            desc: '点击菜单栏 LK →「偏好设置与模型 / Ollama 配置...」(⌘,)，无需手改配置文件即可选用本地 Ollama 或云端大模型并测试连通性；在「系统设置 > 辅助功能」勾选 LingoKey 即可生效。',
          },
        ].map((item) => (
          <div
            key={item.step}
            className="rounded-xl bg-white border border-slate-200/90 p-5 space-y-1.5"
          >
            <h2 className="text-sm font-semibold text-slate-900">{item.step}</h2>
            <p className="text-xs text-slate-600 leading-relaxed">{item.desc}</p>
          </div>
        ))}
      </div>

      {/* Code Explorer */}
      <div className="rounded-xl bg-white border border-slate-200/90 overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-3 border-b lg:border-b-0 lg:border-r border-slate-200/80 bg-slate-50/70 p-3 space-y-1">
          {MAC_SWIFT_FILES.map((file) => {
            const selected = file.filename === currentFile.filename;
            return (
              <button
                key={file.filename}
                type="button"
                onClick={() => setActiveFile(file.filename)}
                className={`w-full text-left flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-mono transition-colors ${
                  selected
                    ? 'bg-white text-[#0071E3] font-semibold shadow-xs border border-slate-200/80'
                    : 'text-slate-600 hover:bg-slate-200/50 hover:text-slate-900'
                }`}
              >
                {file.filename.endsWith('.sh') ? (
                  <Terminal className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <FileCode2 className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="truncate">{file.path}</span>
              </button>
            );
          })}
        </div>

        <div className="lg:col-span-9 flex flex-col min-w-0">
          <div className="px-5 py-3.5 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-mono font-semibold text-slate-900">
                {currentFile.path}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">{currentFile.description}</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? '已复制' : '复制代码'}
              </button>
              <button
                type="button"
                onClick={handleDownloadSingle}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                下载文件
              </button>
            </div>
          </div>

          <pre className="p-5 overflow-x-auto text-xs leading-relaxed font-mono bg-[#0F172A] text-slate-100 max-h-[540px]">
            <code>{currentFile.content}</code>
          </pre>
        </div>
      </div>
    </div>
  );
}
