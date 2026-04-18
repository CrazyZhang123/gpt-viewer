import React, { useRef, useState } from "react";
import { Link } from "react-router-dom";
import AppIcon from "@/components/AppIcon";

const suggestionSeeds = [
  {
    title: "追踪体育经济",
    copy: "通过营收、薪资与收视率分析主要体育联赛，理解哪些运动在增长或衰退。"
  },
  {
    title: "比较生活改善效果",
    copy: "识别高影响力的生活改变，基于收入、健康、住房和时间使用等方面比较。"
  },
  {
    title: "分析技能需求",
    copy: "基于招聘数据、薪酬水平与技术发展趋势，哪些技能的需求增长最快。"
  },
  {
    title: "追踪健身趋势",
    copy: "识别人气增长最快的运动类型、体育项目与健身课程。"
  }
];

export default function DeepResearchRoute() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [inputText, setInputText] = useState("");

  const handleAttachClick = () => {
    fileInputRef.current?.click();
  };

  const handleInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInputText(e.target.value);
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 240)}px`;
    }
  };

  const handleSuggestionClick = (copy: string) => {
    setInputText(copy);
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 240)}px`;
      textareaRef.current.focus();
    }
  };

  return (
    <div className="route-body research-route">
      <div className="research-hero">
        <div className="research-hero-icon-shell">
          <AppIcon name="research" className="research-hero-icon" />
        </div>
        <h1 className="research-title">准备好了，随时开始</h1>
        <p className="research-subtitle">提出复杂问题，获取带来源的完整报告。</p>
      </div>

      <div className="research-composer deep-research-composerbox">
        <textarea
          ref={textareaRef}
          className="composer-textarea research-composer-textarea"
          placeholder="获取详细报告"
          value={inputText}
          onChange={handleInput}
          rows={2}
        />
        <div className="deep-research-toolbar">
          <div className="research-toolbar-left">
            <button type="button" className="toolbar-add-btn" aria-label="添加内容" onClick={handleAttachClick}>
              <AppIcon name="plus" />
            </button>
            <input type="file" style={{ display: "none" }} ref={fileInputRef} multiple />

            <button type="button" className="toolbar-pill-btn pill-blue">
              <AppIcon name="research" />
              <span>深度研究</span>
            </button>

            <button type="button" className="toolbar-pill-btn">
              <AppIcon name="apps" />
              <span>应用</span>
              <AppIcon name="chevron-down" />
            </button>

            <button type="button" className="toolbar-pill-btn">
              <AppIcon name="globe" />
              <span>站点</span>
              <AppIcon name="chevron-down" />
            </button>
          </div>

          <div className="research-toolbar-right">
            <button type="button" className="toolbar-add-btn" aria-label="语音输入">
              <AppIcon name="mic" />
            </button>
            <button type="button" className={`submit-circle-btn ${inputText.trim() ? "submit-ready" : ""}`} aria-label="发送">
              <AppIcon name="waveform" />
            </button>
          </div>
        </div>
      </div>

      <div className="research-suggestion-list">
        {suggestionSeeds.map((item) => (
          <div key={item.title} className="research-suggestion-row" onClick={() => handleSuggestionClick(item.copy)}>
            <span className="research-suggestion-arrow" aria-hidden="true">
              <AppIcon name="arrow-right" />
            </span>
            <div>
              <div className="research-suggestion-title">{item.title}</div>
              <div className="research-suggestion-copy">{item.copy}</div>
            </div>
          </div>
        ))}
      </div>

      <section className="reports-section">
        <div className="section-title-row">
          <div className="section-title-copy">
            <h2>报告</h2>
          </div>
        </div>
        <div className="report-grid">
          <article className="report-card">
            <div className="report-card-top">
              <span className="report-card-pill">准备就绪</span>
            </div>
            <div className="report-card-title">新深度研究</div>
            <div className="report-card-meta">随时在输入框中提交任务以生成包含来源引用的报告。</div>
          </article>
        </div>
      </section>
    </div>
  );
}
