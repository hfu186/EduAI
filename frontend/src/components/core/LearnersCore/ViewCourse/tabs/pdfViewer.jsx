/* eslint-disable react/prop-types */
import { useEffect, useMemo, useRef, useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import { MdDeleteOutline, MdHighlight } from "react-icons/md";
import { toast } from "react-hot-toast";
import { apiConnector } from "@/services/apiConnector";
import { courseEndpoints } from "@/services/apis";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";

pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.js";

export default function PDFViewer({
  pdfUrl,
  subSectionId,
  token,
  isTrial = true,
  onReachEnd,
}) {
  const [numPages, setNumPages] = useState(null);
  const [highlights, setHighlights] = useState([]);
  const [pendingHighlight, setPendingHighlight] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const viewerRef = useRef(null);
  const [renderedPages, setRenderedPages] = useState(0);
  const sentinelRef = useRef(null);
  const onReachEndRef = useRef(onReachEnd);
  const reachedRef = useRef(false);
  const pagesToRender = isTrial ? Math.min(numPages || 0, 3) : numPages || 0;
  const pdfFile = useMemo(
    () => ({
      url: pdfUrl,
      httpHeaders: token ? { Authorization: `Bearer ${token}` } : {},
    }),
    [pdfUrl, token],
  );
  useEffect(() => {
    onReachEndRef.current = onReachEnd;
  });
  useEffect(() => {
    setRenderedPages(0);
    reachedRef.current = false;
  }, [pdfUrl, subSectionId]);

  const allRendered = pagesToRender > 0 && renderedPages >= pagesToRender;

  useEffect(() => {
    if (isTrial || !allRendered || !sentinelRef.current) return undefined;

    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && !reachedRef.current) {
        reachedRef.current = true;
        onReachEndRef.current?.();
      }
    });
    observer.observe(sentinelRef.current);
    return () => observer.disconnect();
  }, [allRendered, isTrial]);
  useEffect(() => {
    if (!subSectionId || !token || isTrial) {
      setHighlights([]);
      return;
    }

    const fetchHighlights = async () => {
      try {
        const response = await apiConnector(
          "GET",
          `${courseEndpoints.GET_HIGHLIGHTS_API}/${subSectionId}`,
          null,
          { Authorization: `Bearer ${token}` },
        );
        if (response?.data?.success) {
          setHighlights(response.data.data);
        }
      } catch (error) {
        console.error("Could not load highlights:", error);
      }
    };

    setPendingHighlight(null);
    fetchHighlights();
  }, [subSectionId, token, isTrial]);

  const getSelectionRects = () => {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return null;

    const selectedText = selection.toString().trim();
    if (!selectedText) return null;

    const range = selection.getRangeAt(0);
    const pageElements = Array.from(
      viewerRef.current?.querySelectorAll("[data-pdf-page]") || [],
    );

    const rectsByPage = pageElements
      .map((pageEl) => {
        const pageBox = pageEl.getBoundingClientRect();
        const pageNumber = Number(pageEl.dataset.pdfPage);

        const rects = Array.from(range.getClientRects())
          .map((rect) => {
            const left = Math.max(rect.left, pageBox.left);
            const right = Math.min(rect.right, pageBox.right);
            const top = Math.max(rect.top, pageBox.top);
            const bottom = Math.min(rect.bottom, pageBox.bottom);

            if (right <= left || bottom <= top) return null;

            return {
              left: (left - pageBox.left) / pageBox.width,
              top: (top - pageBox.top) / pageBox.height,
              width: (right - left) / pageBox.width,
              height: (bottom - top) / pageBox.height,
              unit: "percent",
            };
          })
          .filter(Boolean);

        return rects.length > 0 ? { pageNumber, rects } : null;
      })
      .filter(Boolean);

    if (rectsByPage.length === 0) return null;

    return {
      text: selectedText,
      pages: rectsByPage,
    };
  };

  const captureSelection = () => {
    const selectedHighlight = getSelectionRects();
    if (selectedHighlight) {
      setPendingHighlight(selectedHighlight);
    }
  };

  const addHighlight = async () => {
    const selectedHighlight = getSelectionRects() || pendingHighlight;
    if (!selectedHighlight || isSaving) return;

    setIsSaving(true);
    try {
      const response = await apiConnector(
        "POST",
        courseEndpoints.CREATE_HIGHLIGHT_API,
        {
          subSectionId,
          pdfUrl,
          text: selectedHighlight.text,
          pages: selectedHighlight.pages,
        },
        { Authorization: `Bearer ${token}` },
      );

      if (response?.data?.success) {
        setHighlights((prev) => [...prev, response.data.data]);
      }
    } catch (error) {
      toast.error("Could not save highlight");
      console.error(error);
    } finally {
      setIsSaving(false);
      setPendingHighlight(null);
      window.getSelection()?.removeAllRanges();
    }
  };

  const clearHighlights = async () => {
    if (highlights.length === 0) return;

    try {
      const response = await apiConnector(
        "DELETE",
        `${courseEndpoints.CLEAR_HIGHLIGHTS_API}/${subSectionId}`,
        null,
        { Authorization: `Bearer ${token}` },
      );
      if (response?.data?.success) {
        setHighlights([]);
        setPendingHighlight(null);
      }
    } catch (error) {
      toast.error("Could not clear highlights");
      console.error(error);
    }
  };

  const removeHighlight = async (highlightId) => {
    try {
      const response = await apiConnector(
        "DELETE",
        `${courseEndpoints.DELETE_HIGHLIGHT_API}/${highlightId}`,
        null,
        { Authorization: `Bearer ${token}` },
      );
      if (response?.data?.success) {
        setHighlights((prev) => prev.filter((h) => h._id !== highlightId));
      }
    } catch (error) {
      toast.error("Could not delete highlight");
      console.error(error);
    }
  };

  return (
    <div className="bg-richblack-900">
      {isTrial ? (
        <div className="border-b border-yellow-500/30 bg-yellow-500/10 px-4 py-3 text-center text-sm text-yellow-100">
          Trial preview
        </div>
      ) : (
        <>
          <div className="fixed right-6 top-50 z-[100]">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={addHighlight}
                disabled={!pendingHighlight || isSaving}
                className="inline-flex min-h-[40px] items-center gap-2 bg-yellow-50 px-4 py-2 text-sm font-bold text-richblack-900 transition-all hover:bg-yellow-25 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <MdHighlight className="text-lg" />
                {isSaving ? "Saving..." : "Highlight"}
              </button>
              <button
                type="button"
                onClick={clearHighlights}
                disabled={highlights.length === 0}
                className="inline-flex min-h-[40px] items-center gap-2 border border-richblack-600 bg-richblack-800 px-4 py-2 text-sm font-semibold text-richblack-100 transition-all hover:border-pink-200 hover:text-pink-200 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <MdDeleteOutline className="text-lg" />
                Clear 
              </button>
            </div>
          </div>
        </>
      )}

      <div
        ref={viewerRef}
        onMouseUp={captureSelection}
        onKeyUp={captureSelection}
        className="flex justify-center bg-white p-4"
      >
        <Document
          file={pdfFile}
          onLoadSuccess={({ numPages }) => setNumPages(numPages)}
          loading="Loading PDF..."
          error="Can't download PDF"
        >
          {Array.from({ length: pagesToRender }, (_, i) => {
            const pageNumber = i + 1;
            const pageHighlights = highlights.flatMap((highlight) =>
              (highlight.pages || [])
                .filter((page) => page.pageNumber === pageNumber)
                .flatMap((page) =>
                  page.rects.map((rect) => ({
                    ...rect,
                    highlightId: highlight._id,
                  })),
                ),
            );

            return (
              <div
                key={pageNumber}
                data-pdf-page={pageNumber}
                className="relative mb-4 last:mb-0"
              >
                <Page
                  pageNumber={pageNumber}
                  width={800}
                  onRenderSuccess={() => setRenderedPages((n) => n + 1)}
                />
                <div className="absolute inset-0 z-10 pointer-events-none">
                  {pageHighlights.map((rect, rectIndex) => (
                    <span
                      key={`${pageNumber}-${rectIndex}`}
                      onClick={() => removeHighlight(rect.highlightId)}
                      title="Click to remove"
                      className="absolute rounded-[2px] pointer-events-auto cursor-pointer "
                      style={{
                        left: rect.unit === "percent"
                          ? `${rect.left * 100}%`
                          : rect.left,
                        top: rect.unit === "percent"
                          ? `${rect.top * 100}%`
                          : rect.top,
                        width: rect.unit === "percent"
                          ? `${rect.width * 100}%`
                          : rect.width,
                        height: rect.unit === "percent"
                          ? `${rect.height * 100}%`
                          : rect.height,
                        backgroundColor: "rgba(255, 214, 10, 0.35)",
                        mixBlendMode: "multiply",
                      }}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </Document>
      </div>
      <div ref={sentinelRef} className="h-px w-full" aria-hidden="true" />
    </div>
  );
}
