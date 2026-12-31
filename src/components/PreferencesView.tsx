import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cpu,
  KeyRound,
  Loader2,
  RefreshCw,
  RotateCcw,
  Volume2,
  Zap,
} from 'lucide-react';
import type {
  AccentVoice,
  GrammarSensitivity,
  ImePreferences,
  LlmProviderId,
  LlmProviderInfo,
  PreferredTone,
  ShortcutScheme,
} from '../types/ime';
import { DEFAULT_PREFERENCES } from '../utils/storage';
import { speakEnglish } from '../utils/speech';

interface PreferencesViewProps {
  preferences: ImePreferences;
  onChange: (next: ImePreferences) => void;
}

interface TestState {
  testing: boolean;
  ok?: boolean;
  message?: string;
  latencyMs?: number;
}

export function PreferencesView({ preferences, onChange }: PreferencesViewProps) {
  const [providers, setProviders] = useState<LlmProviderInfo[]>([]);
  const [loadingProviders, setLoadingProviders] = useState(true);
  const [testState, setTestState] = useState<TestState>({ testing: false });

  const update = <K extends keyof ImePreferences>(key: K, value: ImePreferences[K]) => {
    onChange({ ...preferences, [key]: value });
  };

  const fetchProviders = useCallback(async () => {
    setLoadingProviders(true);
    try {
      const resp = await fetch('/api/llm/providers');
      const data = await resp.json();
      if (resp.ok && Array.isArray(data.providers)) {
        setProviders(data.providers as LlmProviderInfo[]);
      }
    } catch {
      // keep existing providers list
    } finally {
      setLoadingProviders(false);
    }
  }, []);

  useEffect(() => {
    void fetchProviders();
  }, [fetchProviders]);

  const activeProvider =
    providers.find((p) => p.id === preferences.llmProvider) ?? providers[0] ?? null;

  const handleSelectProvider = (provider: LlmProviderInfo) => {
    setTestState({ testing: false });
    onChange({
      ...preferences,
      llmProvider: provider.id,
      llmModel: provider.defaultModel,
    });
  };

  const handleTestConnection = async () => {
    setTestState({ testing: true });
    try {
      const resp = await fetch('/api/llm/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          providerId: preferences.llmProvider,
          modelId: preferences.llmModel,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setTestState({
          testing: false,
          ok: false,
          message: data?.error || '连接测试失败，请检查模型配置。',
        });
        return;
      }
      setTestState({
        testing: false,
        ok: true,
        latencyMs: data.latencyMs,
        message: `连通正常（${data.model}）`,
      });
    } catch (err: unknown) {
      setTestState({
        testing: false,
        ok: false,
        message: err instanceof Error ? err.message : '无法连接到后端服务。',
      });
    }
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            模型引擎与输入法偏好
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            自由切换内置引擎、中国电信星辰（Xing4.1-Preview）、主流大模型或自定义 OpenAI 兼容端点，并调整输入法快捷键与口音。
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setTestState({ testing: false });
            onChange(DEFAULT_PREFERENCES);
          }}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          恢复默认
        </button>
      </div>

      {/* Group 0: LLM Provider & Custom Model Configuration */}
      <section className="rounded-xl bg-white border border-slate-200/90 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4 text-[#0071E3] shrink-0" />
            <h2 className="text-sm font-semibold text-slate-900">大模型引擎接入</h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void fetchProviders()}
              disabled={loadingProviders}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingProviders ? 'animate-spin' : ''}`} />
              刷新密钥状态
            </button>
            <button
              type="button"
              onClick={() => void handleTestConnection()}
              disabled={testState.testing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0071E3] hover:bg-[#0062C4] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {testState.testing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Zap className="w-3.5 h-3.5" />
              )}
              测试连通性
            </button>
          </div>
        </div>

        {/* Provider Selector Grid */}
        <div className="p-5 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {providers.map((provider) => {
              const isSelected = preferences.llmProvider === provider.id;
              return (
                <button
                  key={provider.id}
                  type="button"
                  onClick={() => handleSelectProvider(provider)}
                  className={`text-left p-3.5 rounded-lg border transition-colors ${
                    isSelected
                      ? 'border-[#0071E3] bg-[#0071E3]/[0.04]'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900 leading-snug">
                      {provider.name}
                    </span>
                    {provider.configured ? (
                      <CheckCircle2
                        className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5"
                        aria-label="已配置"
                      />
                    ) : (
                      <KeyRound
                        className="w-4 h-4 text-amber-600 shrink-0 mt-0.5"
                        aria-label="待配置服务端密钥"
                      />
                    )}
                  </div>
                  <div className="mt-1 text-xs text-slate-500 flex items-center gap-1.5 truncate">
                    <span className="font-mono truncate">{provider.defaultModel}</span>
                  </div>
                  <div className="mt-2 text-[11px] flex items-center gap-1.5">
                    <span
                      className={
                        provider.configured
                          ? 'text-emerald-700 font-medium'
                          : 'text-amber-700 font-medium'
                      }
                    >
                      {provider.configured ? '服务端已就绪' : '待配置 Secrets'}
                    </span>
                    <span className="text-slate-300" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-slate-400 truncate">
                      {provider.protocol === 'gemini' ? '原生 SDK' : 'OpenAI 兼容'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Provider Details & Model ID Picker */}
          {activeProvider && (
            <div className="pt-4 border-t border-slate-100 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900">
                    当前选择：{activeProvider.name}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 leading-relaxed">
                    {activeProvider.notes}
                  </p>
                </div>

                <div className="text-xs font-mono text-slate-600 shrink-0">
                  端点：{activeProvider.baseUrlDisplay}
                </div>
              </div>

              {/* Model ID Selection */}
              <div className="space-y-2">
                <label
                  htmlFor="llm-model-input"
                  className="block text-xs font-medium text-slate-700"
                >
                  模型名称（Model ID）
                </label>

                <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                  {activeProvider.presetModels.length > 0 && (
                    <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
                      {activeProvider.presetModels.map((modelName) => (
                        <button
                          key={modelName}
                          type="button"
                          onClick={() => update('llmModel', modelName)}
                          className={`px-2.5 py-1.5 text-xs font-mono rounded-md transition-colors whitespace-nowrap shrink-0 ${
                            preferences.llmModel === modelName
                              ? 'bg-white text-slate-900 font-semibold shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {modelName}
                        </button>
                      ))}
                    </div>
                  )}

                  {activeProvider.id !== 'gemini' && (
                    <input
                      id="llm-model-input"
                      type="text"
                      value={preferences.llmModel}
                      onChange={(e) => update('llmModel', e.target.value)}
                      placeholder="输入自定义模型名称，如 Xing4.1-Preview"
                      className="flex-1 min-w-[220px] px-3 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0071E3]/25 focus:border-[#0071E3]"
                    />
                  )}
                </div>
              </div>

              {/* Server Secrets Configuration Guide (No raw API key inputs in UI) */}
              {activeProvider.id !== 'gemini' && (
                <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3.5 space-y-2 text-xs text-slate-600">
                  <div className="font-semibold text-slate-800">
                    服务端密钥配置方式（Settings &gt; Secrets）
                  </div>
                  <p className="leading-relaxed">
                    为确保密钥绝不暴露在浏览器前端，所有第三方模型密钥均保存在服务端环境变量中。请打开右上角{' '}
                    <span className="font-medium text-slate-900">Settings &gt; Secrets</span>{' '}
                    添加以下变量并重启服务即可生效：
                  </p>
                  <div className="font-mono text-[11px] bg-white border border-slate-200/80 rounded-md p-2.5 space-y-1 text-slate-800 overflow-x-auto">
                    {activeProvider.id === 'teleai' ? (
                      <>
                        <div>TELEAI_API_KEY=&lt;你的天翼 AI 平台 API Key&gt;</div>
                        <div>TELEAI_BASE_URL=https://api-maas.teleai.com.cn/v1</div>
                        <div>TELEAI_MODEL=Xing4.1-Preview</div>
                      </>
                    ) : activeProvider.id === 'custom' ? (
                      <>
                        <div>CUSTOM_LLM_BASE_URL=https://your-openai-compatible-host/v1</div>
                        <div>CUSTOM_LLM_API_KEY=&lt;你的自定义模型 API Key&gt;</div>
                        <div>CUSTOM_LLM_MODEL=&lt;默认模型名称&gt;</div>
                      </>
                    ) : (
                      activeProvider.envKeys.map((envName) => (
                        <div key={envName}>{envName}=&lt;你的 {activeProvider.name} API Key&gt;</div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* Live Connectivity Test Feedback */}
              {testState.message && (
                <div
                  className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg text-xs border ${
                    testState.ok
                      ? 'bg-emerald-50/70 border-emerald-200 text-emerald-800'
                      : 'bg-red-50/70 border-red-200 text-red-800'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {testState.ok ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                    )}
                    <span className="break-words">{testState.message}</span>
                  </div>
                  {typeof testState.latencyMs === 'number' && (
                    <span className="font-mono tabular-nums whitespace-nowrap shrink-0">
                      {testState.latencyMs} ms
                    </span>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Group 1: Trigger & Shortcut Scheme */}
      <section className="rounded-xl bg-white border border-slate-200/90 divide-y divide-slate-100">
        <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">一键上屏快捷键方案</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              选择候选框 1~4 项的快捷修饰键（浏览器中若 ⌘+数字 被标签页占用，可切换为 ⌥+数字）
            </p>
          </div>
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
            {(
              [
                { id: 'cmd-num', label: '⌘ + 1~4' },
                { id: 'opt-num', label: '⌥ Option + 1~4' },
              ] as Array<{ id: ShortcutScheme; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => update('shortcutScheme', opt.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  preferences.shortcutScheme === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">停顿自动触发延迟</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              打字停顿多久后自动弹出英文候选或语法建议
            </p>
          </div>
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
            {[
              { ms: 350, label: '极速 350ms' },
              { ms: 500, label: '均衡 500ms' },
              { ms: 850, label: '从容 850ms' },
              { ms: 0, label: '仅手动 ⌘↩' },
            ].map((opt) => (
              <button
                key={opt.ms}
                type="button"
                onClick={() => update('autoTriggerDelayMs', opt.ms)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  preferences.autoTriggerDelayMs === opt.ms
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Group 2: English Style & Grammar Sensitivity */}
      <section className="rounded-xl bg-white border border-slate-200/90 divide-y divide-slate-100">
        <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">首项候选英文风格倾向</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              决定按下 Tab 键默认采纳第 1 条地道英文时的语气风格
            </p>
          </div>
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
            {(
              [
                { id: 'natural', label: '地道口语' },
                { id: 'professional', label: '职场专业' },
                { id: 'concise', label: '简洁凝练' },
                { id: 'academic', label: '学术严谨' },
              ] as Array<{ id: PreferredTone; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => update('preferredTone', opt.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  preferences.preferredTone === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">英文语法检查严格度</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              控制检查英文时是否同时标注中式英语（Chinglish）与不地道用词搭配
            </p>
          </div>
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
            {(
              [
                { id: 'grammar_and_style', label: '语法 + 中式润色' },
                { id: 'grammar_only', label: '仅纠正硬性语法' },
              ] as Array<{ id: GrammarSensitivity; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => update('grammarSensitivity', opt.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  preferences.grammarSensitivity === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Group 3: Pronunciation & Speech */}
      <section className="rounded-xl bg-white border border-slate-200/90 divide-y divide-slate-100">
        <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">英文朗读口音</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              使用系统语音合成朗读候选句与地道词块，强化听觉记忆
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'en-US', label: '美式 en-US' },
                  { id: 'en-GB', label: '英式 en-GB' },
                ] as Array<{ id: AccentVoice; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => update('accentVoice', opt.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    preferences.accentVoice === opt.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() =>
                speakEnglish(
                  'Let me look into this and circle back to you shortly.',
                  preferences.accentVoice,
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Volume2 className="w-3.5 h-3.5" />
              试听
            </button>
          </div>
        </div>

        <div className="p-5 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">候选上屏时自动朗读</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              每次通过快捷键将英文插入文档时，自动轻声读出该句发音
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={preferences.autoSpeakOnCommit}
            onClick={() => update('autoSpeakOnCommit', !preferences.autoSpeakOnCommit)}
            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors shrink-0 ${
              preferences.autoSpeakOnCommit ? 'bg-[#0071E3]' : 'bg-slate-300'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                preferences.autoSpeakOnCommit ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </section>
    </div>
  );
}
