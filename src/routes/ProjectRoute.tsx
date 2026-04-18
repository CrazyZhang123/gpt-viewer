import React from "react";
import { useParams } from "react-router-dom";
import { useProjectContext } from "@/store/projectStore";
import AppIcon from "@/components/AppIcon";

export default function ProjectRoute() {
    const { projectId } = useParams();
    const { projects } = useProjectContext();
    const project = projects.find((p) => p.id === projectId);

    if (!project) {
        return (
            <div className="route-body">
                <p className="route-title">项目未找到</p>
                <p className="route-placeholder">请从侧边栏选择一个已有项目，或创建新项目。</p>
            </div>
        );
    }

    return (
        <div className="route-body project-route">
            <div className="project-header">
                <AppIcon name="project" className="project-header-icon" />
                <h1 className="project-title">{project.name}</h1>
            </div>
            <div className="project-content">
                <div className="project-empty-state">
                    <AppIcon name="project" className="project-empty-icon" />
                    <h2>开始构建</h2>
                    <p>在此项目中添加对话、文件与指令。</p>
                    <button type="button" className="project-add-button">
                        <AppIcon name="plus" className="project-add-icon" />
                        添加内容
                    </button>
                </div>
            </div>
        </div>
    );
}
