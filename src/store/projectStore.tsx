import React, { PropsWithChildren, createContext, useCallback, useContext, useEffect, useState } from "react";

/* ── Types ── */
export type Project = {
    id: string;
    name: string;
    icon?: string;
    createdAt: string;
    updatedAt: string;
};

type ProjectContextValue = {
    projects: Project[];
    createProject: (name: string, icon?: string) => Project;
    deleteProject: (id: string) => void;
    renameProject: (id: string, name: string) => void;
};

/* ── Storage helpers (swap for API later) ── */
const STORAGE_KEY = "chatgpt-viewer-projects";

function loadProjects(): Project[] {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        return raw ? JSON.parse(raw) : [];
    } catch {
        return [];
    }
}

function persistProjects(projects: Project[]) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
}

function generateId(): string {
    return `proj_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/* ── Context ── */
const ProjectContext = createContext<ProjectContextValue | null>(null);

export function useProjectContext(): ProjectContextValue {
    const context = useContext(ProjectContext);
    if (!context) {
        throw new Error("useProjectContext must be used inside ProjectProvider");
    }
    return context;
}

/* ── Provider ── */
export function ProjectProvider({ children }: PropsWithChildren) {
    const [projects, setProjects] = useState<Project[]>([]);

    useEffect(() => {
        setProjects(loadProjects());
    }, []);

    const save = useCallback((updated: Project[]) => {
        setProjects(updated);
        persistProjects(updated);
    }, []);

    const createProject = useCallback((name: string, icon?: string): Project => {
        const now = new Date().toISOString();
        const project: Project = {
            id: generateId(),
            name: name.trim() || "未命名项目",
            icon,
            createdAt: now,
            updatedAt: now,
        };
        const updated = [project, ...projects];
        save(updated);
        return project;
    }, [projects, save]);

    const deleteProject = useCallback((id: string) => {
        save(projects.filter((p) => p.id !== id));
    }, [projects, save]);

    const renameProject = useCallback((id: string, name: string) => {
        save(
            projects.map((p) =>
                p.id === id ? { ...p, name: name.trim() || p.name, updatedAt: new Date().toISOString() } : p
            )
        );
    }, [projects, save]);

    const value: ProjectContextValue = {
        projects,
        createProject,
        deleteProject,
        renameProject,
    };

    return <ProjectContext.Provider value={value}>{children}</ProjectContext.Provider>;
}
