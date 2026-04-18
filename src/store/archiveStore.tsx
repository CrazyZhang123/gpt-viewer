import React, { PropsWithChildren, createContext, useContext, useEffect, useMemo, useState } from "react";
import { normalizeArchive } from "@/utils/archive";
import { getAllArchives, saveArchive } from "@/utils/storage";
import type { Archive, StoredArchive } from "@/types/archive";

const ACTIVE_ALIAS_KEY = "chatgpt-viewer-active-alias";

type ArchiveContextValue = {
  archives: StoredArchive[];
  activeAlias?: string;
  activeArchive?: Archive;
  ready: boolean;
  saving: boolean;
  setActiveAlias: (alias: string) => void;
  importArchive: (file: File) => Promise<void>;
};

const ArchiveContext = createContext<ArchiveContextValue | null>(null);

function sortArchives(records: StoredArchive[]): StoredArchive[] {
  return [...records].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
}

export function useArchiveContext(): ArchiveContextValue {
  const context = useContext(ArchiveContext);
  if (!context) {
    throw new Error("ArchiveContext must be used inside ArchiveProvider");
  }
  return context;
}

export function ArchiveProvider({ children }: PropsWithChildren) {
  const [archives, setArchives] = useState<StoredArchive[]>([]);
  const [activeAlias, setActiveAlias] = useState<string | undefined>(undefined);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      const loaded = await getAllArchives();
      const sorted = sortArchives(loaded);
      setArchives(sorted);
      const storedAlias = localStorage.getItem(ACTIVE_ALIAS_KEY);
      if (storedAlias && sorted.some((entry) => entry.alias === storedAlias)) {
        setActiveAlias(storedAlias);
      } else if (sorted.length > 0) {
        setActiveAlias(sorted[0].alias);
      }
      setReady(true);
    })();
  }, []);

  useEffect(() => {
    if (activeAlias) {
      localStorage.setItem(ACTIVE_ALIAS_KEY, activeAlias);
    }
  }, [activeAlias]);

  const activeArchive = useMemo(() => archives.find((entry) => entry.alias === activeAlias)?.archive, [archives, activeAlias]);

  const importArchive = async (file: File) => {
    setSaving(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const archive = normalizeArchive(parsed);
      const stored: StoredArchive = {
        alias: archive.manifest.source_alias,
        archive,
        updatedAt: new Date().toISOString()
      };
      const saved = await saveArchive(stored);
      setArchives((prev) => {
        const filtered = prev.filter((entry) => entry.alias !== saved.alias);
        return sortArchives([...filtered, saved]);
      });
      setActiveAlias(saved.alias);
    } catch (error) {
      console.error("导入归档失败：", error);
      throw error;
    } finally {
      setSaving(false);
    }
  };

  const contextValue: ArchiveContextValue = {
    archives,
    activeAlias,
    activeArchive,
    ready,
    saving,
    setActiveAlias: (alias: string) => setActiveAlias(alias),
    importArchive
  };

  return <ArchiveContext.Provider value={contextValue}>{children}</ArchiveContext.Provider>;
}
