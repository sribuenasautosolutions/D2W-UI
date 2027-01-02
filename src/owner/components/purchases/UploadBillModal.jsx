import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  Monitor,
  Plus,
  X,
} from "lucide-react";
import api from "../../../services/api";
import BillColumnMapperModal from "./BillColumnMapperModal";
import "./UploadBillModal.css";

const ALLOWED_EXTENSIONS = [".csv", ".xls", ".xlsx", ".pdf", ".jpg", ".jpeg", ".png"];
const OCR_EXTENSIONS = [".pdf", ".jpg", ".jpeg", ".png"];
const IMAGE_EXTENSIONS = [".jpg", ".jpeg", ".png"];

function getExt(name = "") {
  const dot = name.lastIndexOf(".");
  return dot < 0 ? "" : name.slice(dot).toLowerCase();
}

export default function UploadBillModal({
  open,
  storeId,
  onClose,
  onParsed,
}) {
  const inputRef = useRef(null);
  const timerRef = useRef(null);

  // "choice" | "preview" | "uploading"
  const [step, setStep] = useState("choice");
  const [progress, setProgress] = useState(12);
  const [statusText, setStatusText] = useState("Uploading File");
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState("");
  const [columnPreview, setColumnPreview] = useState(null);
  const [selectedImages, setSelectedImages] = useState([]);

  const clearSelectedImages = (items = selectedImages) => {
    items.forEach((item) => {
      if (item.url) URL.revokeObjectURL(item.url);
    });
  };

  useEffect(() => {
    if (open) {
      setStep("choice");
      setProgress(12);
      setStatusText("Uploading File");
      setFileName("");
      setError("");
      setColumnPreview(null);
      setSelectedImages((prev) => {
        clearSelectedImages(prev);
        return [];
      });
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [open]);

  useEffect(() => {
    if (!open || step === "uploading") return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, step, onClose]);

  if (!open && !columnPreview) return null;

  const startProgressTicker = (isPdfOrImg) => {
    if (timerRef.current) clearInterval(timerRef.current);
    setProgress(16);
    setStatusText("Uploading File");
    let current = 16;
    timerRef.current = setInterval(() => {
      current = Math.min(88, current + (current < 45 ? 10 : current < 70 ? 5 : 2));
      setProgress(current);
      if (current >= 40 && current < 70) {
        setStatusText(isPdfOrImg ? "Scanning Bill & Detecting Columns" : "Reading Excel / CSV Rows");
      } else if (current >= 70) {
        setStatusText("Preparing Items for Review");
      }
    }, 350);
  };

  const stopProgressTicker = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const handleFileSelected = async (file) => {
    if (!file) return;
    setError("");

    if (!storeId) {
      setError("Select a store before uploading a vendor bill.");
      return;
    }

    const ext = getExt(file.name);
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      setError("Choose a PDF, JPG, PNG, CSV, XLS, or XLSX file.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError("The file must not exceed 10 MB.");
      return;
    }

    const isPdf = ext === ".pdf";
    const isOcr = OCR_EXTENSIONS.includes(ext);

    setFileName(file.name);
    setStep("uploading");
    startProgressTicker(isOcr);

    try {
      const formData = new FormData();
      formData.append("file", file);
      if (isOcr) {
        formData.append("storeId", String(storeId));
      }

      if (isPdf) {
        const previewRes = await api.post("/vendor-purchases/import/preview-columns", formData, {
          headers: { "Content-Type": "multipart/form-data" },
          timeout: 65000,
        });
        if (previewRes.data?.headers?.length && previewRes.data?.rows?.length) {
          stopProgressTicker();
          setProgress(100);
          setStatusText("Columns Ready");
          setTimeout(() => {
            setColumnPreview(previewRes.data);
          }, 260);
          return;
        }
      }

      const endpoint = isOcr ? "/vendor-purchases/import/ocr" : "/vendor-purchases/import/parse";
      const response = await api.post(endpoint, formData, {
        headers: { "Content-Type": "multipart/form-data" },
        timeout: 65000,
      });
      stopProgressTicker();
      setProgress(100);
      setStatusText("Done");
      setTimeout(async () => {
        onClose?.();
        await onParsed(response.data);
      }, 260);
    } catch (err) {
      stopProgressTicker();
      setStep("choice");
      setError(
        err?.response?.data?.message ||
          err?.response?.data?.error ||
          err?.message ||
          "Unable to read the uploaded bill file."
      );
    }
  };

  if (columnPreview) {
    return (
      <BillColumnMapperModal
        open={Boolean(columnPreview)}
        preview={columnPreview}
        storeId={storeId}
        onClose={() => {
          setColumnPreview(null);
          onClose?.();
        }}
        onApply={async (mappedResult) => {
          setColumnPreview(null);
          onClose?.();
          await onParsed(mappedResult);
        }}
      />
    );
  }

  const uploadMultiImages = async (imageEntries) => {
    if (!imageEntries?.length) return;
    if (!storeId) {
      setError("Select a store before uploading vendor bill images.");
      return;
    }
    setError("");
    setFileName(`${imageEntries.length} bill page${imageEntries.length === 1 ? "" : "s"}`);
    setStep("uploading");
    startProgressTicker(true);

    try {
      const formData = new FormData();
      imageEntries.forEach((entry) => formData.append("files", entry.file));
      formData.append("storeId", String(storeId));
      const response = await api.post("/vendor-purchases/import/ocr-multi", formData, {
        headers: { "Content-Type": "multipart/form-data" },
        timeout: 90000,
      });
      stopProgressTicker();
      setProgress(100);
      setStatusText("Done");
      setTimeout(async () => {
        clearSelectedImages(imageEntries);
        setSelectedImages([]);
        onClose?.();
        await onParsed(response.data);
      }, 260);
    } catch (err) {
      stopProgressTicker();
      setStep("preview");
      setError(
        err?.response?.data?.message ||
          err?.response?.data?.error ||
          err?.message ||
          "Unable to read the uploaded bill images."
      );
    }
  };

  const handleFilesSelected = async (fileList) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    setError("");

    if (!storeId) {
      setError("Select a store before uploading a vendor bill.");
      return;
    }

    // Multiple images (or adding images while already on preview step)
    const allImages = files.every((f) => IMAGE_EXTENSIONS.includes(getExt(f.name)));
    if (allImages && (files.length > 1 || step === "preview")) {
      const oversized = files.find((f) => f.size > 10 * 1024 * 1024);
      if (oversized) {
        setError(`"${oversized.name}" exceeds the 10 MB limit.`);
        return;
      }
      const nextEntries = files.map((file) => ({
        id: `${file.name}-${file.size}-${Math.random().toString(36).slice(2)}`,
        file,
        url: URL.createObjectURL(file),
      }));
      setSelectedImages((prev) => {
        const merged = [...prev, ...nextEntries].slice(0, 10);
        if (prev.length + nextEntries.length > 10) {
          setError("Maximum 10 bill images allowed at once.");
        }
        return merged;
      });
      setStep("preview");
      return;
    }

    await handleFileSelected(files[0]);
  };

  const removeImage = (id) => {
    setSelectedImages((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target?.url) URL.revokeObjectURL(target.url);
      const next = prev.filter((i) => i.id !== id);
      if (!next.length) setStep("choice");
      return next;
    });
  };

  return (
    <div
      className="ubm-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && step !== "uploading") onClose?.();
      }}
    >
      <input
        ref={inputRef}
        type="file"
        multiple
        accept=".csv,.xls,.xlsx,.pdf,.jpg,.jpeg,.png"
        hidden
        onChange={(e) => {
          // Copy FileList BEFORE clearing e.target.value (FileList is live in Chrome!)
          const picked = Array.from(e.target.files || []);
          e.target.value = "";
          handleFilesSelected(picked);
        }}
      />

      {step === "uploading" ? (
        <div className="ubm-modal ubm-modal-uploading" role="dialog" aria-modal="true">
          <div className="ubm-scan-stage">
            <div className="ubm-scan-doc">
              <FileText size={44} strokeWidth={1.6} />
              <div className="ubm-scan-line" />
            </div>
          </div>

          <h2 className="ubm-upload-title">{statusText}</h2>
          {fileName && <div className="ubm-upload-file">{fileName}</div>}

          <div className="ubm-progress-track">
            <div className="ubm-progress-fill" style={{ width: `${progress}%` }} />
          </div>

          <p className="ubm-upload-note">Please do not close this. Upload in progress</p>
        </div>
      ) : step === "preview" ? (
        <div className="ubm-modal ubm-modal-choice ubm-modal-preview" role="dialog" aria-modal="true">
          <button type="button" className="ubm-close" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>

          <div className="ubm-col-title">
            <Monitor size={22} className="ubm-col-icon" />
            <h3>Selected Bill Pages ({selectedImages.length})</h3>
          </div>
          <p className="ubm-col-sub">All pages will be scanned in order and merged into one bill</p>

          {error && (
            <div className="ubm-error">
              <AlertCircle size={16} />
              <span>{error}</span>
            </div>
          )}

          <div className="ubm-thumb-grid">
            {selectedImages.map((img, idx) => (
              <div key={img.id} className="ubm-thumb-card">
                <img src={img.url} alt={`Page ${idx + 1}`} />
                <span className="ubm-thumb-badge">Page {idx + 1}</span>
                <button
                  type="button"
                  className="ubm-thumb-remove"
                  onClick={() => removeImage(img.id)}
                  aria-label={`Remove page ${idx + 1}`}
                >
                  <X size={12} />
                </button>
              </div>
            ))}
            {selectedImages.length < 10 && (
              <button
                type="button"
                className="ubm-thumb-add"
                onClick={() => inputRef.current?.click()}
              >
                <Plus size={20} />
                <span>Add Page</span>
              </button>
            )}
          </div>

          <div className="ubm-preview-actions">
            <button
              type="button"
              className="ubm-btn-outline"
              onClick={() => {
                clearSelectedImages();
                setSelectedImages([]);
                setStep("choice");
              }}
            >
              Back
            </button>
            <button
              type="button"
              className="ubm-btn-primary"
              onClick={() => uploadMultiImages(selectedImages)}
            >
              Scan {selectedImages.length} Page{selectedImages.length === 1 ? "" : "s"}
            </button>
          </div>
        </div>
      ) : (
        <div className="ubm-modal ubm-modal-choice" role="dialog" aria-modal="true">
          <button type="button" className="ubm-close" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>

          {error && (
            <div className="ubm-error">
              <AlertCircle size={16} />
              <span>{error}</span>
            </div>
          )}

          <div className="ubm-col">
            <div className="ubm-col-title">
              <Monitor size={24} className="ubm-col-icon" />
              <h3>Upload From Desktop</h3>
            </div>
            <p className="ubm-col-sub">Directly upload your vendor bill file</p>

            <ul className="ubm-checks">
              <li><CheckCircle2 size={17} /> <span>Fastest way to import bills <strong>from your system</strong></span></li>
              <li><CheckCircle2 size={17} /> <span>Supports <strong>PDF, multiple JPG/PNG images, Excel &amp; CSV</strong></span></li>
              <li><CheckCircle2 size={17} /> <span>Auto-detects columns and lets you <strong>review before saving</strong></span></li>
            </ul>

            <button
              type="button"
              className="ubm-btn-primary"
              onClick={() => inputRef.current?.click()}
            >
              Upload From Desktop
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
