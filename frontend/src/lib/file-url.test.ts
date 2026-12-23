import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { buildDoc } from "../test/builders";
import { api, ApiError } from "./api";
import { useFileOpener, useFileUrl } from "./file-url";

const FIRST_URL = "/api/documents/1/file";
const SECOND_URL = "/api/documents/2/file";
const PDF = "application/pdf";
const WORD = "application/msword";
const OFFLINE = new ApiError(0, "offline", "You are offline.");

const buildBlob = (type = PDF) => new Blob(["content"], { type });

const buildTab = () => ({ opener: window, location: { replace: vi.fn() }, close: vi.fn() });

function deferFile() {
  let deliver!: (file: Blob) => void;
  const file = new Promise<Blob>((resolve) => {
    deliver = resolve;
  });
  return { file, deliver };
}

function spyOnObjectUrls() {
  let count = 0;
  const create = vi.spyOn(URL, "createObjectURL").mockImplementation(() => `blob:${++count}`);
  const revoke = vi.spyOn(URL, "revokeObjectURL");
  return { create, revoke };
}

let load: MockInstance<typeof api.file>;
let urls: ReturnType<typeof spyOnObjectUrls>;

beforeEach(() => {
  load = vi.spyOn(api, "file").mockResolvedValue(buildBlob());
  urls = spyOnObjectUrls();
});

describe("useFileUrl", () => {
  it("loads the file through the API and releases it on unmount", async () => {
    const { result, unmount } = renderHook(() => useFileUrl(FIRST_URL));
    expect(result.current.objectUrl).toBeNull();
    await waitFor(() => expect(result.current.objectUrl).toBe("blob:1"));
    expect(load).toHaveBeenCalledExactlyOnceWith("/documents/1/file");
    expect(urls.revoke).not.toHaveBeenCalled();
    unmount();
    expect(urls.revoke).toHaveBeenCalledExactlyOnceWith("blob:1");
  });

  it("releases the old file and hides it when the file changes", async () => {
    const { result, rerender } = renderHook(({ url }) => useFileUrl(url), {
      initialProps: { url: FIRST_URL },
    });
    await waitFor(() => expect(result.current.objectUrl).toBe("blob:1"));
    rerender({ url: SECOND_URL });
    expect(result.current.objectUrl).toBeNull();
    expect(urls.revoke).toHaveBeenCalledExactlyOnceWith("blob:1");
    await waitFor(() => expect(result.current.objectUrl).toBe("blob:2"));
    expect(load).toHaveBeenLastCalledWith("/documents/2/file");
  });

  it("makes no address for a file that arrives after unmount", async () => {
    const { file, deliver } = deferFile();
    load.mockReturnValue(file);
    const { unmount } = renderHook(() => useFileUrl(FIRST_URL));
    unmount();
    await act(async () => deliver(buildBlob()));
    expect(urls.create).not.toHaveBeenCalled();
  });

  it("gives the error when the file can't be loaded", async () => {
    load.mockRejectedValue(OFFLINE);
    const { result } = renderHook(() => useFileUrl(FIRST_URL));
    await waitFor(() => expect(result.current.error).toBe(OFFLINE));
    expect(result.current.objectUrl).toBeNull();
  });
});

describe("useFileOpener", () => {
  const setup = () => {
    const tab = buildTab();
    const open = vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
    const downloads: { href: string; name: string }[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloads.push({ href: this.href, name: this.download });
    });
    return { tab, open, downloads, ...renderHook(() => useFileOpener()) };
  };

  it("opens a PDF in a new tab and releases it on unmount", async () => {
    const { tab, downloads, result, unmount } = setup();
    await result.current(buildDoc({ content_type: PDF, url: FIRST_URL }));
    expect(load).toHaveBeenCalledExactlyOnceWith("/documents/1/file");
    expect(tab.location.replace).toHaveBeenCalledExactlyOnceWith("blob:1");
    expect(tab.opener).toBeNull();
    expect(downloads).toEqual([]);
    expect(urls.revoke).not.toHaveBeenCalled();
    unmount();
    expect(urls.revoke).toHaveBeenCalledExactlyOnceWith("blob:1");
  });

  it("downloads an office document under its own name", async () => {
    const { open, downloads, result } = setup();
    await result.current(buildDoc({ content_type: WORD, original_name: "contract.doc" }));
    expect(open).not.toHaveBeenCalled();
    expect(downloads).toEqual([{ href: "blob:1", name: "contract.doc" }]);
  });

  it("downloads a PDF when the browser blocks the new tab", async () => {
    const { open, downloads, result } = setup();
    open.mockReturnValue(null);
    await result.current(buildDoc({ original_name: "invoice.pdf" }));
    expect(downloads).toEqual([{ href: "blob:1", name: "invoice.pdf" }]);
  });

  it("closes the empty tab and passes the error on when loading fails", async () => {
    load.mockRejectedValue(OFFLINE);
    const { tab, result } = setup();
    await expect(result.current(buildDoc())).rejects.toBe(OFFLINE);
    expect(tab.close).toHaveBeenCalledOnce();
  });

  it("closes the empty tab when the page is left before the file arrives", async () => {
    const { file, deliver } = deferFile();
    load.mockReturnValue(file);
    const { tab, result, unmount } = setup();
    const opening = result.current(buildDoc());
    unmount();
    deliver(buildBlob());
    await opening;
    expect(tab.close).toHaveBeenCalledOnce();
    expect(urls.create).not.toHaveBeenCalled();
  });
});
