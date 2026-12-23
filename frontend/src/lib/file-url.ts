import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";
import type { Doc } from "./types";

const API_PREFIX = /^\/api(?=\/)/;
const IMAGE_TYPE_PREFIX = "image/";
const PDF_TYPE = "application/pdf";
const NEW_TAB = "_blank";

type FileUrl = { objectUrl: string | null; error: Error | null };
type LoadedFile = FileUrl & { url: string };

const NOT_LOADED: FileUrl = { objectUrl: null, error: null };

const loadFile = (url: string): Promise<Blob> => api.file(url.replace(API_PREFIX, ""));

const opensInTab = (contentType: string): boolean =>
  contentType.startsWith(IMAGE_TYPE_PREFIX) || contentType === PDF_TYPE;

export function useFileUrl(url: string): FileUrl {
  const [loaded, setLoaded] = useState<LoadedFile | null>(null);
  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    const showFile = (file: Blob) => {
      if (!active) return;
      objectUrl = URL.createObjectURL(file);
      setLoaded({ url, objectUrl, error: null });
    };
    const showError = (error: Error) => {
      if (active) setLoaded({ url, objectUrl: null, error });
    };
    loadFile(url).then(showFile, showError);
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url]);
  return loaded?.url === url ? loaded : NOT_LOADED;
}

function openBlankTab(): Window | null {
  const tab = window.open("", NEW_TAB);
  if (tab) tab.opener = null;
  return tab;
}

function download(objectUrl: string, name: string): void {
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = name;
  link.click();
}

export function useFileOpener(): (doc: Doc) => Promise<void> {
  const mounted = useRef(false);
  const objectUrls = useRef<string[]>([]);
  useEffect(() => {
    const opened = objectUrls.current;
    mounted.current = true;
    return () => {
      mounted.current = false;
      opened.splice(0).forEach((objectUrl) => URL.revokeObjectURL(objectUrl));
    };
  }, []);
  return useCallback(async (doc: Doc) => {
    const tab = opensInTab(doc.content_type) ? openBlankTab() : null;
    try {
      const file = await loadFile(doc.url);
      if (!mounted.current) {
        tab?.close();
        return;
      }
      const objectUrl = URL.createObjectURL(file);
      objectUrls.current.push(objectUrl);
      if (tab) tab.location.replace(objectUrl);
      else download(objectUrl, doc.original_name);
    } catch (error) {
      tab?.close();
      throw error;
    }
  }, []);
}
