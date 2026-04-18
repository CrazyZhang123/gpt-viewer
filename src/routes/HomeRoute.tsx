import React, { useRef, useState, useEffect } from "react";
import AppIcon from "@/components/AppIcon";

export default function HomeRoute() {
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
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 200)}px`;
    }
  };

  const handleSuggestionClick = (copy: string) => {
    setInputText(copy);
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 200)}px`;
      textareaRef.current.focus();
    }
  };

  return (
    <div className="route-body home-route">
      <div className="home-hero-copy">
        <h1 className="home-display-title">需要帮忙吗？</h1>
      </div>

      <div className="prompt-composer home-composer">
        <div className="prompt-composer-main">
          <button type="button" className="prompt-round-button" aria-label="添加内容" onClick={handleAttachClick}>
            <AppIcon name="plus" />
          </button>
          <input type="file" style={{ display: "none" }} ref={fileInputRef} multiple />
          <textarea
            ref={textareaRef}
            className="composer-textarea"
            placeholder="给 ChatGPT 发消息"
            value={inputText}
            onChange={handleInput}
            rows={1}
          />
          <button type="button" className="prompt-icon-button" aria-label="语音输入">
            <AppIcon name="mic" />
          </button>
          <button type="button" className={`prompt-send-button ${inputText.trim() ? "active" : ""}`} aria-label="发送">
            <AppIcon name="waveform" />
          </button>
        </div>
      </div>

      <div className="home-suggestions">
        <button className="home-suggestion-chip" onClick={() => handleSuggestionClick("创建一张未来的城市风景图像")}>
          <AppIcon name="image" />
          <span>创建图像</span>
        </button>
        <button className="home-suggestion-chip" onClick={() => handleSuggestionClick("帮我总结下以下文本的主要观点：\n\n")}>
          <AppIcon name="codex" />
          <span>总结文本</span>
        </button>
        <button className="home-suggestion-chip" onClick={() => handleSuggestionClick("分析一下目前全球股市的最新科技板块走势")}>
          <AppIcon name="research" />
          <span>深度分析</span>
        </button>
        <button className="home-suggestion-chip" onClick={() => handleSuggestionClick("请给我更多操作建议")}>
          <AppIcon name="more" />
          <span>更多操作</span>
        </button>
      </div>
    </div>
  );
}
