import React from "react";
import AppIcon from "@/components/AppIcon";

export default function CodexRoute() {
    return (
        <div className="route-body codex-route">
            <div className="codex-hero">
                <div className="codex-hero-icon-shell">
                    <AppIcon name="codex" className="codex-hero-icon" />
                </div>
                <h1 className="codex-title">Codex</h1>
                <p className="codex-subtitle">
                    云端编码代理，可以并行完成多项任务。
                </p>
            </div>
            <div className="codex-actions">
                <button type="button" className="codex-cta-button">
                    开始使用
                </button>
            </div>
            <div className="codex-feature-grid">
                <div className="codex-feature-card">
                    <h3>编写代码</h3>
                    <p>描述你的需求，Codex 生成可运行的代码。</p>
                </div>
                <div className="codex-feature-card">
                    <h3>修复 Bug</h3>
                    <p>粘贴出错代码，获取修复方案与解释。</p>
                </div>
                <div className="codex-feature-card">
                    <h3>代码审查</h3>
                    <p>上传代码文件，获取质量评估与优化建议。</p>
                </div>
            </div>
        </div>
    );
}
