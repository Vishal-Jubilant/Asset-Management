import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  FileSpreadsheet,
  Download,
  X,
  Send,
  RotateCcw,
  AlertCircle,
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import Button from '../components/Button';
import api from '../utils/api';
import { isExcelAttachment, getAttachmentBlobUrl } from '../utils/attachment';
import {
  clipboardToRichHtml,
  formatPlainTextToSafeHtml,
  sanitizeRichHtml,
  stripHtmlToText,
} from '../utils/richText';

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;
const ACCEPTED_EXCEL_TYPES =
  '.xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv';
const DESCRIPTION_RICH_TEXT_CLASSES =
  "text-[14px] font-normal text-slate-600 leading-relaxed [&_b]:font-extrabold [&_strong]:font-extrabold [&_b]:text-black [&_strong]:text-black [&_[style*='bold']]:font-extrabold [&_[style*='bold']]:text-black [&_[style*='700']]:font-extrabold [&_[style*='700']]:text-black [&_[style*='800']]:font-extrabold [&_[style*='800']]:text-black";

const formatFileSize = (bytes) => {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const triggerFileDownload = (file) => {
  const url = getAttachmentBlobUrl(file);
  if (!url) return;
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name || 'attachment';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  if (url.startsWith('blob:')) {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
};

const readFileAsDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Failed to read Excel file.'));
    reader.readAsDataURL(file);
  });

const formatTodaySendDate = () => {
  const now = new Date();
  const day = String(now.getDate()).padStart(2, '0');
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const year = now.getFullYear();
  return `${day}-${month}-${year}`;
};

const BoldIcon = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    fillRule="evenodd"
    aria-hidden="true"
    className={className}
  >
    <path d="M15.6 11.79c.97-.67 1.65-1.77 1.65-2.79 0-2.26-1.75-4-4-4H7v14h7.04c2.09 0 3.71-1.7 3.71-3.79 0-1.52-.86-2.82-2.15-3.42zM10 7.5h3c.83 0 1.5.67 1.5 1.5s-.67 1.5-1.5 1.5h-3v-3zm3.5 9H10v-3h3.5c.83 0 1.5.67 1.5 1.5s-.67 1.5-1.5 1.5z" />
  </svg>
);

const ExcelFileCard = ({ file, onRemove }) => (
  <div className="flex items-center gap-2.5 bg-slate-50/70 px-3 py-2 rounded-xl border border-slate-200">
    <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 flex items-center gap-1 flex-shrink-0 text-[10px] font-bold border border-emerald-200">
      <FileSpreadsheet size={11} />
      XLS
    </span>

    <span className="truncate flex-1 text-[12px] font-medium text-slate-700" title={file.name}>
      {file.name}
    </span>

    <span className="text-[11px] text-slate-400 tabular-nums flex-shrink-0">
      {formatFileSize(file.size)}
    </span>

    <button
      type="button"
      onClick={() => triggerFileDownload(file)}
      className="text-slate-500 hover:text-brand-700 p-1 hover:bg-brand-50 rounded-lg transition-colors cursor-pointer"
      title="Download file"
    >
      <Download size={13} />
    </button>

    <button
      type="button"
      onClick={onRemove}
      className="text-slate-400 hover:text-rose-600 p-1 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
      title="Remove file"
    >
      <X size={13} />
    </button>
  </div>
);

const Mail = () => {
  const [toExcelFile, setToExcelFile] = useState(null);
  const [isDraggingToFile, setIsDraggingToFile] = useState(false);

  const [subject, setSubject] = useState('');
  const [descriptionHtml, setDescriptionHtml] = useState('');

  const [isBoldActive, setIsBoldActive] = useState(false);
  const [selectionToolbar, setSelectionToolbar] = useState({
    visible: false,
    top: 0,
    left: 0,
  });

  const [errors, setErrors] = useState({});
  const [isSending, setIsSending] = useState(false);
  const [submitBanner, setSubmitBanner] = useState(null);

  const toFileInputRef = useRef(null);
  const editorBodyRef = useRef(null);
  const descriptionEditorRef = useRef(null);

  const updateSelectionState = useCallback(() => {
    const editorEl = descriptionEditorRef.current;
    const bodyEl = editorBodyRef.current;
    if (!editorEl || !bodyEl) return;

    const selection = window.getSelection();
    const isInsideEditor =
      selection &&
      selection.rangeCount > 0 &&
      editorEl.contains(selection.anchorNode) &&
      editorEl.contains(selection.focusNode);

    if (!isInsideEditor) {
      setIsBoldActive(false);
      setSelectionToolbar((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }

    try {
      setIsBoldActive(Boolean(document.queryCommandState('bold')));
    } catch {
      setIsBoldActive(false);
    }

    if (selection.isCollapsed || !selection.toString().trim()) {
      setSelectionToolbar((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }

    const range = selection.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    const bodyRect = bodyEl.getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) {
      setSelectionToolbar((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }

    const rawTop = rect.top - bodyRect.top - 40;
    const top = Math.round(rawTop < 6 ? rect.bottom - bodyRect.top + 8 : rawTop);
    const rawLeft = rect.left - bodyRect.left + rect.width / 2 - 16;
    const left = Math.round(
      Math.min(Math.max(rawLeft, 8), Math.max(8, bodyRect.width - 40))
    );

    setSelectionToolbar({ visible: true, top, left });
  }, []);

  useEffect(() => {
    document.addEventListener('selectionchange', updateSelectionState);
    return () => document.removeEventListener('selectionchange', updateSelectionState);
  }, [updateSelectionState]);

  const processToExcelFiles = (fileList) => {
    const file = fileList?.[0];
    if (!file) return;

    if (!isExcelAttachment(file)) {
      setErrors((prev) => ({
        ...prev,
        to: 'Only Excel (.xlsx, .xls, .csv) files are allowed.',
      }));
      return;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      setErrors((prev) => ({
        ...prev,
        to: 'Excel file exceeds the 10MB limit.',
      }));
      return;
    }

    setToExcelFile(file);
    setErrors((prev) => ({ ...prev, to: '' }));
  };

  const handleToFileChange = (e) => {
    processToExcelFiles(e.target.files);
    if (toFileInputRef.current) {
      toFileInputRef.current.value = '';
    }
  };

  const handleToFileDrop = (e) => {
    e.preventDefault();
    setIsDraggingToFile(false);
    processToExcelFiles(e.dataTransfer?.files);
  };

  const removeToExcelFile = () => {
    setToExcelFile(null);
    if (toFileInputRef.current) {
      toFileInputRef.current.value = '';
    }
  };

  const syncDescriptionFromDom = () => {
    const el = descriptionEditorRef.current;
    if (!el) return;
    const rawHtml = el.innerHTML;
    const plainText = (el.textContent || '').replace(/\u00a0/g, ' ').trim();
    const hasTable = el.querySelector('table') !== null;

    if (!plainText && !hasTable) {
      if (rawHtml !== '') {
        el.innerHTML = '';
      }
      setDescriptionHtml('');
      return;
    }

    setDescriptionHtml(rawHtml);
    setErrors((prev) => (prev.description ? { ...prev, description: '' } : prev));
  };

  const insertHtmlAtCursor = (htmlFragment) => {
    const el = descriptionEditorRef.current;
    if (!el) return;
    el.focus();
    const selection = window.getSelection();
    if (selection && selection.rangeCount > 0 && el.contains(selection.anchorNode)) {
      const range = selection.getRangeAt(0);
      range.deleteContents();
      const frag = range.createContextualFragment(htmlFragment);
      const lastNode = frag.lastChild;
      range.insertNode(frag);
      if (lastNode) {
        const newRange = document.createRange();
        newRange.setStartAfter(lastNode);
        newRange.collapse(true);
        selection.removeAllRanges();
        selection.addRange(newRange);
      }
    } else {
      el.insertAdjacentHTML('beforeend', htmlFragment);
    }
    syncDescriptionFromDom();
  };

  const handleToggleBold = () => {
    const el = descriptionEditorRef.current;
    if (!el) return;
    if (document.activeElement !== el) {
      el.focus();
    }
    document.execCommand('bold', false, null);
    syncDescriptionFromDom();
    requestAnimationFrame(updateSelectionState);
  };

  const handleDescriptionKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
      e.preventDefault();
      handleToggleBold();
    }
  };

  const handleDescriptionPaste = (e) => {
    const clipboardData = e.clipboardData;
    if (!clipboardData) return;

    const { hasTable, html } = clipboardToRichHtml(clipboardData);
    if (hasTable && html) {
      e.preventDefault();
      insertHtmlAtCursor(`${html}<div><br></div>`);
      return;
    }

    const plainText = clipboardData.getData('text/plain') || '';
    if (plainText) {
      e.preventDefault();
      insertHtmlAtCursor(formatPlainTextToSafeHtml(plainText));
    }
  };

  const handleReset = () => {
    if (isSending) return;
    setToExcelFile(null);
    if (toFileInputRef.current) {
      toFileInputRef.current.value = '';
    }
    setSubject('');
    setDescriptionHtml('');
    if (descriptionEditorRef.current) {
      descriptionEditorRef.current.innerHTML = '';
    }
    setErrors({});
    setSubmitBanner(null);
    setIsBoldActive(false);
    setSelectionToolbar({ visible: false, top: 0, left: 0 });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSending) return;
    setSubmitBanner(null);

    const nextErrors = {};
    if (!toExcelFile) {
      nextErrors.to = 'Please attach an Excel file (.xlsx, .xls, .csv).';
    }

    if (!subject.trim()) {
      nextErrors.subject = 'Please enter a subject.';
    }

    const plainDescription = stripHtmlToText(descriptionHtml).trim();
    if (!plainDescription) {
      nextErrors.description = 'Please enter a description.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors((prev) => ({ ...prev, ...nextErrors }));
      return;
    }

    setIsSending(true);

    try {
      const fileDataUrl = await readFileAsDataUrl(toExcelFile);
      const safeHtml = sanitizeRichHtml(descriptionHtml);
      const sendDate = formatTodaySendDate();

      const response = await api.post('/mail/send', {
        excelFile: {
          name: toExcelFile.name,
          type: toExcelFile.type || '',
          data: fileDataUrl,
        },
        subject: subject.trim(),
        descriptionHtml: safeHtml,
        sendDate,
      });

      const data = response.data || {};

      const bannerType =
        data.sentCount > 0 && data.failedCount === 0
          ? 'success'
          : data.sentCount > 0
            ? 'warning'
            : 'error';

      setSubmitBanner({
        type: bannerType,
        message: data.message || 'Mail batch processed.',
      });
    } catch (error) {
      const errMsg =
        error?.response?.data?.detail ||
        error?.message ||
        'Failed to send emails. Please try again.';
      setSubmitBanner({
        type: 'error',
        message: errMsg,
      });
    } finally {
      setIsSending(false);
    }
  };

  const descriptionCharCount = stripHtmlToText(descriptionHtml).length;

  return (
    <div className="w-full space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500 pb-12">
      <div>
        <h1 className="text-3xl font-bold text-slate-900 tracking-tight">Mail</h1>
        <p className="text-slate-500 mt-1 text-sm">
          Upload an Excel recipient sheet, set a subject, and compose your formatted message.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        noValidate
        className="bg-white border border-slate-200/70 shadow-sm rounded-2xl overflow-hidden"
      >
        <div className="p-6 lg:p-8 space-y-6">
          {/* To Field (Excel Upload) */}
        <div className="space-y-2">
          <div
            onClick={() => toFileInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingToFile(true);
            }}
            onDragLeave={() => setIsDraggingToFile(false)}
            onDrop={handleToFileDrop}
            role="button"
            aria-label="Upload Excel file"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                toFileInputRef.current?.click();
              }
            }}
            className={`flex items-center gap-3 px-4 py-3.5 border border-dashed rounded-xl cursor-pointer transition-all group shadow-sm focus:outline-none ${
              errors.to
                ? 'border-rose-300 bg-white focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500/50'
                : isDraggingToFile
                  ? 'border-brand-500/50 bg-brand-50/50'
                  : 'border-slate-300 bg-white hover:border-brand-500/50 hover:bg-brand-50/20 focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500/50'
            }`}
          >
            <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-200/80 group-hover:bg-white flex items-center justify-center shadow-xs transition-colors flex-shrink-0">
              <FileSpreadsheet
                size={16}
                className="text-emerald-600 group-hover:text-brand-600 transition-colors"
              />
            </div>
            <div>
              <p className="text-[13px] font-medium text-slate-700 group-hover:text-brand-700 transition-colors">
                {toExcelFile
                  ? 'Click or drop a file to replace the Excel sheet'
                  : 'Click to attach or drag & drop an Excel file'}
              </p>
              <p className="text-[11px] text-slate-400">
                Supports .xlsx, .xls, .csv • Up to 10MB
              </p>
            </div>
          </div>

          <input
            ref={toFileInputRef}
            type="file"
            accept={ACCEPTED_EXCEL_TYPES}
            onChange={handleToFileChange}
            className="hidden"
          />

          {errors.to && (
            <p className="text-xs text-rose-600 font-medium flex items-center gap-1.5">
              <AlertCircle size={13} />
              <span>{errors.to}</span>
            </p>
          )}

          {toExcelFile && (
            <div className="pt-1">
              <ExcelFileCard file={toExcelFile} onRemove={removeToExcelFile} />
            </div>
          )}
        </div>

        {/* Subject Field */}
        <div className="space-y-2">
          <label
            htmlFor="mail-subject-input"
            className="text-[13px] font-semibold text-slate-700 block"
          >
            Subject <span className="text-red-500 ml-0.5">*</span>
          </label>
          <input
            id="mail-subject-input"
            type="text"
            value={subject}
            onChange={(e) => {
              setSubject(e.target.value);
              if (errors.subject) {
                setErrors((prev) => ({ ...prev, subject: '' }));
              }
            }}
            placeholder="Enter email subject..."
            className={`w-full h-[46px] px-3.5 bg-white border rounded-xl text-[13px] text-slate-800 placeholder:text-slate-400 shadow-sm transition-all focus:outline-none ${
              errors.subject
                ? 'border-rose-300 focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500/50'
                : 'border-slate-200/80 focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500/50'
            }`}
          />
          {errors.subject && (
            <p className="text-xs text-rose-600 font-medium flex items-center gap-1.5">
              <AlertCircle size={13} />
              <span>{errors.subject}</span>
            </p>
          )}
        </div>

        {/* Description Field with Word Selection Bold Option */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-[13px] font-semibold text-slate-700">
              Description <span className="text-red-500 ml-0.5">*</span>
            </label>
            <span className="text-[11px] font-medium tabular-nums text-slate-400">
              {descriptionCharCount} chars
            </span>
          </div>

          <div
            className={`bg-white border rounded-xl shadow-sm transition-all ${
              errors.description
                ? 'border-rose-300 focus-within:ring-2 focus-within:ring-rose-500/20 focus-within:border-rose-500/50'
                : 'border-slate-200/80 focus-within:ring-2 focus-within:ring-brand-500/20 focus-within:border-brand-500/50'
            }`}
          >
            {/* Formatting Toolbar */}
            <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-slate-200 bg-slate-50/70 rounded-t-xl">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleToggleBold();
                  }}
                  aria-label="Bold"
                  aria-pressed={isBoldActive}
                  title="Bold (Ctrl+B)"
                  className={`inline-flex items-center justify-center w-8 h-8 rounded-lg border transition-all cursor-pointer ${
                    isBoldActive
                      ? 'bg-brand-600 text-white border-brand-600 shadow-xs'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-brand-300 hover:text-brand-700 hover:bg-brand-50/50'
                  }`}
                >
                  <BoldIcon className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Editable Area */}
            <div ref={editorBodyRef} className="relative">
              {selectionToolbar.visible && (
                <div
                  style={{
                    top: `${selectionToolbar.top}px`,
                    left: `${selectionToolbar.left}px`,
                  }}
                  className="absolute z-20"
                >
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleToggleBold();
                    }}
                    aria-label={isBoldActive ? 'Unbold' : 'Bold'}
                    aria-pressed={isBoldActive}
                    className={`inline-flex items-center justify-center w-8 h-8 rounded-lg shadow-lg border transition-colors cursor-pointer ${
                      isBoldActive
                        ? 'bg-brand-600 text-white border-brand-600'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50 hover:text-brand-700'
                    }`}
                    title={isBoldActive ? 'Unbold (Ctrl+B)' : 'Bold (Ctrl+B)'}
                  >
                    <BoldIcon className="w-4 h-4" />
                  </button>
                </div>
              )}

              {!descriptionHtml && (
                <div className="pointer-events-none absolute top-3 left-3.5 right-3.5 text-[14px] text-slate-400 select-none">
                  Write your mail message here... Select any words and click B to bold.
                </div>
              )}

              <div
                ref={descriptionEditorRef}
                contentEditable
                suppressContentEditableWarning
                spellCheck={false}
                role="textbox"
                aria-multiline="true"
                aria-label="Description"
                onInput={syncDescriptionFromDom}
                onKeyUp={updateSelectionState}
                onMouseUp={updateSelectionState}
                onKeyDown={handleDescriptionKeyDown}
                onPaste={handleDescriptionPaste}
                onBlur={() =>
                  setSelectionToolbar((prev) =>
                    prev.visible ? { ...prev, visible: false } : prev
                  )
                }
                className={`rich-description-content w-full px-3.5 py-3 min-h-[180px] max-h-[380px] overflow-auto focus:outline-none ${DESCRIPTION_RICH_TEXT_CLASSES}`}
              />
            </div>
          </div>

          {errors.description && (
            <p className="text-xs text-rose-600 font-medium flex items-center gap-1.5">
              <AlertCircle size={13} />
              <span>{errors.description}</span>
            </p>
          )}
        </div>

        {submitBanner && (
          <div
            className={`flex items-start gap-2.5 px-4 py-3 rounded-xl border text-[13px] ${
              submitBanner.type === 'error'
                ? 'bg-rose-50 border-rose-200 text-rose-900'
                : submitBanner.type === 'warning'
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-900'
            }`}
          >
            {submitBanner.type === 'error' ? (
              <AlertCircle size={17} className="text-rose-600 mt-0.5 flex-shrink-0" />
            ) : (
              <CheckCircle2
                size={17}
                className={`${submitBanner.type === 'warning' ? 'text-amber-600' : 'text-emerald-600'} mt-0.5 flex-shrink-0`}
              />
            )}
            <span>{submitBanner.message}</span>
          </div>
        )}
        </div>

        {/* Form Actions */}
        <div className="px-6 lg:px-8 py-4 bg-slate-50/70 border-t border-slate-100 flex items-center justify-end gap-3">
          <Button
            type="button"
            variant="secondary"
            onClick={handleReset}
            disabled={isSending}
            className="h-10 px-4 gap-2 leading-none cursor-pointer disabled:opacity-50"
          >
            <RotateCcw size={15} className="flex-shrink-0" />
            <span>Clear</span>
          </Button>
          <Button
            type="submit"
            variant="primary"
            disabled={isSending}
            className="h-10 px-5 gap-2 leading-none cursor-pointer disabled:opacity-60"
          >
            {isSending ? (
              <>
                <Loader2 size={15} className="flex-shrink-0 animate-spin" />
                <span>Sending...</span>
              </>
            ) : (
              <>
                <Send size={15} className="flex-shrink-0" />
                <span>Send Mail</span>
              </>
            )}
          </Button>
        </div>
      </form>
    </div>
  );
};

export default Mail;
