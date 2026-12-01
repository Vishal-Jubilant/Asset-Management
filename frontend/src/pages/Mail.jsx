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
  Bold,
  Italic,
  Underline,
  Strikethrough,
  List,
  ListOrdered,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Baseline,
  Highlighter,
  Link2,
  RemoveFormatting,
  Undo2,
  Redo2,
  ChevronDown,
  Paperclip,
  FileText,
  Eye,
} from 'lucide-react';
import Button from '../components/Button';
import api from '../utils/api';
import {
  isExcelAttachment,
  isPdfAttachment,
  isImageAttachment,
  getAttachmentBlobUrl,
} from '../utils/attachment';
import {
  clipboardToRichHtml,
  formatPlainTextToSafeHtml,
  sanitizeRichHtml,
  stripHtmlToText,
} from '../utils/richText';

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;
const MAX_TOTAL_EXTRA_ATTACHMENTS_BYTES = 15 * 1024 * 1024;
const ACCEPTED_EXCEL_TYPES =
  '.xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv';
const ACCEPTED_EXTRA_ATTACHMENT_TYPES =
  '.pdf,application/pdf,.png,.jpg,.jpeg,.gif,.webp,.bmp,image/png,image/jpeg,image/gif,image/webp,image/bmp';
const DESCRIPTION_RICH_TEXT_CLASSES =
  "text-[14px] font-normal text-slate-600 leading-relaxed [&_b]:font-extrabold [&_strong]:font-extrabold [&_b]:text-black [&_strong]:text-black [&_[style*='bold']]:font-extrabold [&_[style*='bold']]:text-black [&_[style*='700']]:font-extrabold [&_[style*='700']]:text-black [&_[style*='800']]:font-extrabold [&_[style*='800']]:text-black [&_i]:italic [&_em]:italic [&_u]:underline [&_s]:line-through [&_strike]:line-through [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:my-1.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:my-1.5 [&_li]:my-0.5 [&_a]:text-brand-600 [&_a]:underline [&_font[size='2']]:text-xs [&_font[size='3']]:text-[14px] [&_font[size='5']]:text-[18px] [&_font[size='6']]:text-[22px]";

const TEXT_SIZE_OPTIONS = [
  { value: '2', label: 'Small' },
  { value: '3', label: 'Normal' },
  { value: '5', label: 'Large' },
  { value: '6', label: 'Title' },
];

const TEXT_COLOR_SWATCHES = [
  { label: 'Default', value: '#475569' },
  { label: 'Black', value: '#0f172a' },
  { label: 'Blue', value: '#2563eb' },
  { label: 'Green', value: '#16a34a' },
  { label: 'Amber', value: '#d97706' },
  { label: 'Red', value: '#dc2626' },
  { label: 'Purple', value: '#7c3aed' },
];

const HIGHLIGHT_COLOR_SWATCHES = [
  { label: 'Yellow', value: '#fef08a' },
  { label: 'Green', value: '#bbf7d0' },
  { label: 'Blue', value: '#bfdbfe' },
  { label: 'Pink', value: '#fbcfe8' },
  { label: 'Orange', value: '#fed7aa' },
];

const DEFAULT_ACTIVE_FORMATS = {
  bold: false,
  italic: false,
  underline: false,
  strikethrough: false,
  unorderedList: false,
  orderedList: false,
  alignLeft: false,
  alignCenter: false,
  alignRight: false,
};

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

const isAllowedMailExtraAttachment = (file) => {
  if (!file) return false;
  const name = (file.name || '').toLowerCase();
  const type = (file.type || '').toLowerCase();
  if (name.endsWith('.svg') || type.includes('svg')) return false;
  return isPdfAttachment(file) || isImageAttachment(file);
};

const previewAttachmentFile = (file) => {
  const url = getAttachmentBlobUrl(file);
  if (!url) return;
  window.open(url, '_blank', 'noopener,noreferrer');
  if (url.startsWith('blob:')) {
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
};

const readFileAsDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error(`Failed to read file "${file.name}".`));
    reader.readAsDataURL(file);
  });

const formatTodaySendDate = () => {
  const now = new Date();
  const day = String(now.getDate()).padStart(2, '0');
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const year = now.getFullYear();
  return `${day}-${month}-${year}`;
};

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

const ExtraAttachmentCard = ({ file, onRemove }) => {
  const isPdf = isPdfAttachment(file);
  return (
    <div className="flex items-center gap-2.5 bg-slate-50/70 px-3 py-2 rounded-xl border border-slate-200">
      {isPdf ? (
        <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-600 flex items-center gap-1 flex-shrink-0 text-[10px] font-bold border border-rose-200">
          <FileText size={11} />
          PDF
        </span>
      ) : (
        <span className="px-1.5 py-0.5 rounded bg-teal-50 text-teal-700 flex items-center justify-center flex-shrink-0 text-[10px] font-bold border border-teal-200">
          IMG
        </span>
      )}

      <span className="truncate flex-1 text-[12px] font-medium text-slate-700" title={file.name}>
        {file.name}
      </span>

      <span className="text-[11px] text-slate-400 tabular-nums flex-shrink-0">
        {formatFileSize(file.size)}
      </span>

      <button
        type="button"
        onClick={() => previewAttachmentFile(file)}
        className="text-slate-500 hover:text-brand-700 p-1 hover:bg-brand-50 rounded-lg transition-colors cursor-pointer"
        title="Preview file"
      >
        <Eye size={13} />
      </button>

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
};

const Mail = () => {
  const [toExcelFile, setToExcelFile] = useState(null);
  const [isDraggingToFile, setIsDraggingToFile] = useState(false);

  const [subject, setSubject] = useState('');
  const [descriptionHtml, setDescriptionHtml] = useState('');
  const [extraAttachments, setExtraAttachments] = useState([]);
  const [isDraggingExtraFiles, setIsDraggingExtraFiles] = useState(false);

  const [activeFormats, setActiveFormats] = useState(DEFAULT_ACTIVE_FORMATS);
  const [selectedTextSize, setSelectedTextSize] = useState('3');
  const [selectedTextColor, setSelectedTextColor] = useState('#0f172a');
  const [selectedHighlightColor, setSelectedHighlightColor] = useState('#fef08a');
  const [activeToolbarMenu, setActiveToolbarMenu] = useState(null); // 'size' | 'color' | 'highlight' | 'link' | null
  const [linkUrlInput, setLinkUrlInput] = useState('');
  const [linkError, setLinkError] = useState('');
  const [selectionToolbar, setSelectionToolbar] = useState({
    visible: false,
    top: 0,
    left: 0,
  });

  const [errors, setErrors] = useState({});
  const [isSending, setIsSending] = useState(false);
  const [submitBanner, setSubmitBanner] = useState(null);

  const toFileInputRef = useRef(null);
  const extraFileInputRef = useRef(null);
  const toolbarRef = useRef(null);
  const editorBodyRef = useRef(null);
  const descriptionEditorRef = useRef(null);
  const savedRangeRef = useRef(null);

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
      setActiveFormats(DEFAULT_ACTIVE_FORMATS);
      setSelectionToolbar((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }

    const currentRange = selection.getRangeAt(0);
    savedRangeRef.current = currentRange.cloneRange();

    const safeQueryState = (cmd) => {
      try {
        return Boolean(document.queryCommandState(cmd));
      } catch {
        return false;
      }
    };

    setActiveFormats({
      bold: safeQueryState('bold'),
      italic: safeQueryState('italic'),
      underline: safeQueryState('underline'),
      strikethrough: safeQueryState('strikeThrough'),
      unorderedList: safeQueryState('insertUnorderedList'),
      orderedList: safeQueryState('insertOrderedList'),
      alignLeft: safeQueryState('justifyLeft'),
      alignCenter: safeQueryState('justifyCenter'),
      alignRight: safeQueryState('justifyRight'),
    });

    if (selection.isCollapsed || !selection.toString().trim()) {
      setSelectionToolbar((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }

    const rect = currentRange.getBoundingClientRect();
    const bodyRect = bodyEl.getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) {
      setSelectionToolbar((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }

    const rawTop = rect.top - bodyRect.top - 42;
    const top = Math.round(rawTop < 6 ? rect.bottom - bodyRect.top + 8 : rawTop);
    const rawLeft = rect.left - bodyRect.left + rect.width / 2 - 72;
    const left = Math.round(
      Math.min(Math.max(rawLeft, 8), Math.max(8, bodyRect.width - 152))
    );

    setSelectionToolbar({ visible: true, top, left });
  }, []);

  useEffect(() => {
    document.addEventListener('selectionchange', updateSelectionState);
    return () => document.removeEventListener('selectionchange', updateSelectionState);
  }, [updateSelectionState]);

  useEffect(() => {
    if (!activeToolbarMenu) return undefined;
    const handleOutsideMouseDown = (e) => {
      if (toolbarRef.current && !toolbarRef.current.contains(e.target)) {
        setActiveToolbarMenu(null);
        setLinkError('');
      }
    };
    document.addEventListener('mousedown', handleOutsideMouseDown);
    return () => document.removeEventListener('mousedown', handleOutsideMouseDown);
  }, [activeToolbarMenu]);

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

  const restoreEditorSelection = () => {
    const el = descriptionEditorRef.current;
    if (!el) return null;
    if (document.activeElement !== el) {
      el.focus();
    }
    const selection = window.getSelection();
    if (
      savedRangeRef.current &&
      selection &&
      el.contains(savedRangeRef.current.startContainer) &&
      el.contains(savedRangeRef.current.endContainer)
    ) {
      selection.removeAllRanges();
      selection.addRange(savedRangeRef.current);
    }
    return el;
  };

  const applyEditorCommand = (command, value = null) => {
    const el = restoreEditorSelection();
    if (!el) return;
    document.execCommand(command, false, value);
    syncDescriptionFromDom();
    requestAnimationFrame(updateSelectionState);
  };

  const handleApplyTextSize = (sizeValue) => {
    setSelectedTextSize(sizeValue);
    setActiveToolbarMenu(null);
    applyEditorCommand('fontSize', sizeValue);
  };

  const handleApplyTextColor = (colorValue) => {
    setSelectedTextColor(colorValue);
    setActiveToolbarMenu(null);
    applyEditorCommand('foreColor', colorValue);
  };

  const handleApplyHighlightColor = (colorValue) => {
    if (colorValue) {
      setSelectedHighlightColor(colorValue);
    }
    setActiveToolbarMenu(null);
    applyEditorCommand('hiliteColor', colorValue || 'transparent');
  };

  const handleApplyLink = (e) => {
    e.preventDefault();
    const rawUrl = linkUrlInput.trim();
    if (!rawUrl) {
      setLinkError('Enter a URL to insert.');
      return;
    }

    const normalizedUrl = /^(https?:\/\/|mailto:)/i.test(rawUrl)
      ? rawUrl
      : `https://${rawUrl}`;
    if (!/^(https?:\/\/|mailto:)/i.test(normalizedUrl) || /\s/.test(normalizedUrl)) {
      setLinkError('Enter a valid http(s) or mailto link.');
      return;
    }

    const el = restoreEditorSelection();
    if (!el) return;
    const selection = window.getSelection();
    if (selection && !selection.isCollapsed) {
      document.execCommand('createLink', false, normalizedUrl);
    } else {
      const safeHref = normalizedUrl
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      insertHtmlAtCursor(`<a href="${safeHref}" target="_blank" rel="noopener noreferrer">${safeHref}</a>`);
    }

    setLinkUrlInput('');
    setLinkError('');
    setActiveToolbarMenu(null);
    syncDescriptionFromDom();
    requestAnimationFrame(updateSelectionState);
  };

  const handleClearFormatting = () => {
    const el = restoreEditorSelection();
    if (!el) return;
    document.execCommand('removeFormat', false, null);
    document.execCommand('unlink', false, null);
    syncDescriptionFromDom();
    requestAnimationFrame(updateSelectionState);
  };

  const handleDescriptionKeyDown = (e) => {
    if (e.ctrlKey || e.metaKey) {
      const key = e.key.toLowerCase();
      if (key === 'b') {
        e.preventDefault();
        applyEditorCommand('bold');
      } else if (key === 'i') {
        e.preventDefault();
        applyEditorCommand('italic');
      } else if (key === 'u') {
        e.preventDefault();
        applyEditorCommand('underline');
      }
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
    setExtraAttachments([]);
    if (extraFileInputRef.current) {
      extraFileInputRef.current.value = '';
    }
    setSubject('');
    setDescriptionHtml('');
    if (descriptionEditorRef.current) {
      descriptionEditorRef.current.innerHTML = '';
    }
    setErrors({});
    setSubmitBanner(null);
    setActiveFormats(DEFAULT_ACTIVE_FORMATS);
    setActiveToolbarMenu(null);
    setLinkUrlInput('');
    setLinkError('');
    savedRangeRef.current = null;
    setSelectionToolbar({ visible: false, top: 0, left: 0 });
  };

  const processExtraAttachmentFiles = (fileList) => {
    const incoming = Array.from(fileList || []);
    if (incoming.length === 0) return;

    const currentTotalSize = extraAttachments.reduce((sum, file) => sum + (file.size || 0), 0);
    let runningTotalSize = currentTotalSize;
    const validAdditions = [];
    let errorMessage = '';

    for (const file of incoming) {
      if (!isAllowedMailExtraAttachment(file)) {
        errorMessage = `Unsupported file "${file.name}". Only Image (PNG, JPG, GIF, WEBP, BMP) and PDF files are allowed.`;
        continue;
      }
      if (!file.size || file.size <= 0) {
        errorMessage = `File "${file.name}" is empty.`;
        continue;
      }
      if (file.size > MAX_FILE_SIZE_BYTES) {
        errorMessage = `File "${file.name}" exceeds the 10MB per-file limit.`;
        continue;
      }
      if (runningTotalSize + file.size > MAX_TOTAL_EXTRA_ATTACHMENTS_BYTES) {
        errorMessage = 'Total attachment size cannot exceed 15MB.';
        continue;
      }

      const isDuplicate =
        extraAttachments.some(
          (existing) =>
            existing.name === file.name &&
            existing.size === file.size &&
            existing.lastModified === file.lastModified
        ) ||
        validAdditions.some(
          (existing) =>
            existing.name === file.name &&
            existing.size === file.size &&
            existing.lastModified === file.lastModified
        );

      if (!isDuplicate) {
        validAdditions.push(file);
        runningTotalSize += file.size;
      }
    }

    if (validAdditions.length > 0) {
      setExtraAttachments((prev) => [...prev, ...validAdditions]);
    }
    setErrors((prev) => ({ ...prev, attachments: errorMessage }));
  };

  const handleExtraFilesChange = (e) => {
    processExtraAttachmentFiles(e.target.files);
    if (extraFileInputRef.current) {
      extraFileInputRef.current.value = '';
    }
  };

  const handleExtraFilesDrop = (e) => {
    e.preventDefault();
    setIsDraggingExtraFiles(false);
    processExtraAttachmentFiles(e.dataTransfer?.files);
  };

  const removeExtraAttachment = (indexToRemove) => {
    setExtraAttachments((prev) => prev.filter((_, idx) => idx !== indexToRemove));
    setErrors((prev) => (prev.attachments ? { ...prev, attachments: '' } : prev));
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
      const [fileDataUrl, encodedAttachments] = await Promise.all([
        readFileAsDataUrl(toExcelFile),
        Promise.all(
          extraAttachments.map(async (file) => ({
            name: file.name,
            type: file.type || '',
            data: await readFileAsDataUrl(file),
          }))
        ),
      ]);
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
        attachments: encodedAttachments,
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
            <div
              ref={toolbarRef}
              className="relative flex flex-wrap items-center gap-1 px-3 py-2 border-b border-slate-200 bg-slate-50/70 rounded-t-xl"
            >
              {/* History */}
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  applyEditorCommand('undo');
                }}
                aria-label="Undo"
                title="Undo (Ctrl+Z)"
                className="inline-flex items-center justify-center w-8 h-8 rounded-lg border bg-white text-slate-700 border-slate-200 hover:border-brand-300 hover:text-brand-700 hover:bg-brand-50/50 transition-all cursor-pointer"
              >
                <Undo2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  applyEditorCommand('redo');
                }}
                aria-label="Redo"
                title="Redo (Ctrl+Y)"
                className="inline-flex items-center justify-center w-8 h-8 rounded-lg border bg-white text-slate-700 border-slate-200 hover:border-brand-300 hover:text-brand-700 hover:bg-brand-50/50 transition-all cursor-pointer"
              >
                <Redo2 className="w-4 h-4" />
              </button>

              <div className="w-px h-5 bg-slate-200 mx-1" />

              {/* Text Size Menu */}
              <div className="relative">
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setActiveToolbarMenu((prev) => (prev === 'size' ? null : 'size'));
                  }}
                  aria-label="Text size"
                  aria-expanded={activeToolbarMenu === 'size'}
                  title="Text Size"
                  className={`inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border text-xs font-medium transition-all cursor-pointer ${
                    activeToolbarMenu === 'size'
                      ? 'bg-brand-50 text-brand-700 border-brand-300'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-brand-300 hover:text-brand-700 hover:bg-brand-50/50'
                  }`}
                >
                  <span>{TEXT_SIZE_OPTIONS.find((opt) => opt.value === selectedTextSize)?.label || 'Normal'}</span>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                </button>
                {activeToolbarMenu === 'size' && (
                  <div className="absolute left-0 top-full mt-1.5 z-30 w-32 bg-white border border-slate-200 rounded-xl shadow-lg py-1">
                    {TEXT_SIZE_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          handleApplyTextSize(opt.value);
                        }}
                        className={`w-full text-left px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                          selectedTextSize === opt.value
                            ? 'bg-brand-50 text-brand-700 font-semibold'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="w-px h-5 bg-slate-200 mx-1" />

              {/* Inline Styles */}
              {[
                { key: 'bold', cmd: 'bold', label: 'Bold', title: 'Bold (Ctrl+B)', Icon: Bold },
                { key: 'italic', cmd: 'italic', label: 'Italic', title: 'Italic (Ctrl+I)', Icon: Italic },
                { key: 'underline', cmd: 'underline', label: 'Underline', title: 'Underline (Ctrl+U)', Icon: Underline },
                { key: 'strikethrough', cmd: 'strikeThrough', label: 'Strikethrough', title: 'Strikethrough', Icon: Strikethrough },
              ].map(({ key, cmd, label, title, Icon }) => (
                <button
                  key={key}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    applyEditorCommand(cmd);
                  }}
                  aria-label={label}
                  aria-pressed={activeFormats[key]}
                  title={title}
                  className={`inline-flex items-center justify-center w-8 h-8 rounded-lg border transition-all cursor-pointer ${
                    activeFormats[key]
                      ? 'bg-brand-600 text-white border-brand-600 shadow-xs'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-brand-300 hover:text-brand-700 hover:bg-brand-50/50'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </button>
              ))}

              <div className="w-px h-5 bg-slate-200 mx-1" />

              {/* Text Color */}
              <div className="relative">
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setActiveToolbarMenu((prev) => (prev === 'color' ? null : 'color'));
                  }}
                  aria-label="Text color"
                  aria-expanded={activeToolbarMenu === 'color'}
                  title="Text Color"
                  className={`inline-flex flex-col items-center justify-center w-8 h-8 rounded-lg border transition-all cursor-pointer ${
                    activeToolbarMenu === 'color'
                      ? 'bg-brand-50 text-brand-700 border-brand-300'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-brand-300 hover:text-brand-700 hover:bg-brand-50/50'
                  }`}
                >
                  <Baseline className="w-3.5 h-3.5" />
                  <span
                    className="w-4 h-0.5 rounded-full mt-0.5"
                    style={{ backgroundColor: selectedTextColor }}
                  />
                </button>
                {activeToolbarMenu === 'color' && (
                  <div className="absolute left-0 top-full mt-1.5 z-30 bg-white border border-slate-200 rounded-xl shadow-lg p-2.5 w-44">
                    <p className="text-[11px] font-semibold text-slate-500 mb-2">Text Color</p>
                    <div className="flex flex-wrap gap-1.5">
                      {TEXT_COLOR_SWATCHES.map((swatch) => (
                        <button
                          key={swatch.value}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handleApplyTextColor(swatch.value);
                          }}
                          title={swatch.label}
                          aria-label={`Text color ${swatch.label}`}
                          className={`w-6 h-6 rounded-full border transition-transform hover:scale-110 cursor-pointer ${
                            selectedTextColor === swatch.value
                              ? 'ring-2 ring-brand-500 ring-offset-1 border-white'
                              : 'border-slate-200'
                          }`}
                          style={{ backgroundColor: swatch.value }}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Highlight Color */}
              <div className="relative">
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setActiveToolbarMenu((prev) => (prev === 'highlight' ? null : 'highlight'));
                  }}
                  aria-label="Highlight color"
                  aria-expanded={activeToolbarMenu === 'highlight'}
                  title="Highlight Color"
                  className={`inline-flex flex-col items-center justify-center w-8 h-8 rounded-lg border transition-all cursor-pointer ${
                    activeToolbarMenu === 'highlight'
                      ? 'bg-brand-50 text-brand-700 border-brand-300'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-brand-300 hover:text-brand-700 hover:bg-brand-50/50'
                  }`}
                >
                  <Highlighter className="w-3.5 h-3.5" />
                  <span
                    className="w-4 h-0.5 rounded-full mt-0.5"
                    style={{ backgroundColor: selectedHighlightColor }}
                  />
                </button>
                {activeToolbarMenu === 'highlight' && (
                  <div className="absolute left-0 top-full mt-1.5 z-30 bg-white border border-slate-200 rounded-xl shadow-lg p-2.5 w-44">
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-[11px] font-semibold text-slate-500">Highlight</p>
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          handleApplyHighlightColor(null);
                        }}
                        className="text-[11px] font-medium text-slate-500 hover:text-slate-700 cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {HIGHLIGHT_COLOR_SWATCHES.map((swatch) => (
                        <button
                          key={swatch.value}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handleApplyHighlightColor(swatch.value);
                          }}
                          title={swatch.label}
                          aria-label={`Highlight ${swatch.label}`}
                          className={`w-6 h-6 rounded-full border transition-transform hover:scale-110 cursor-pointer ${
                            selectedHighlightColor === swatch.value
                              ? 'ring-2 ring-brand-500 ring-offset-1 border-white'
                              : 'border-slate-200'
                          }`}
                          style={{ backgroundColor: swatch.value }}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="w-px h-5 bg-slate-200 mx-1" />

              {/* Lists */}
              {[
                { key: 'unorderedList', cmd: 'insertUnorderedList', label: 'Bullet List', Icon: List },
                { key: 'orderedList', cmd: 'insertOrderedList', label: 'Numbered List', Icon: ListOrdered },
              ].map(({ key, cmd, label, Icon }) => (
                <button
                  key={key}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    applyEditorCommand(cmd);
                  }}
                  aria-label={label}
                  aria-pressed={activeFormats[key]}
                  title={label}
                  className={`inline-flex items-center justify-center w-8 h-8 rounded-lg border transition-all cursor-pointer ${
                    activeFormats[key]
                      ? 'bg-brand-600 text-white border-brand-600 shadow-xs'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-brand-300 hover:text-brand-700 hover:bg-brand-50/50'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </button>
              ))}

              <div className="w-px h-5 bg-slate-200 mx-1" />

              {/* Alignment */}
              {[
                { key: 'alignLeft', cmd: 'justifyLeft', label: 'Align Left', Icon: AlignLeft },
                { key: 'alignCenter', cmd: 'justifyCenter', label: 'Align Center', Icon: AlignCenter },
                { key: 'alignRight', cmd: 'justifyRight', label: 'Align Right', Icon: AlignRight },
              ].map(({ key, cmd, label, Icon }) => (
                <button
                  key={key}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    applyEditorCommand(cmd);
                  }}
                  aria-label={label}
                  aria-pressed={activeFormats[key]}
                  title={label}
                  className={`inline-flex items-center justify-center w-8 h-8 rounded-lg border transition-all cursor-pointer ${
                    activeFormats[key]
                      ? 'bg-brand-600 text-white border-brand-600 shadow-xs'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-brand-300 hover:text-brand-700 hover:bg-brand-50/50'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </button>
              ))}

              <div className="w-px h-5 bg-slate-200 mx-1" />

              {/* Insert Link */}
              <div className="relative">
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setLinkError('');
                    setActiveToolbarMenu((prev) => (prev === 'link' ? null : 'link'));
                  }}
                  aria-label="Insert link"
                  aria-expanded={activeToolbarMenu === 'link'}
                  title="Insert Link"
                  className={`inline-flex items-center justify-center w-8 h-8 rounded-lg border transition-all cursor-pointer ${
                    activeToolbarMenu === 'link'
                      ? 'bg-brand-50 text-brand-700 border-brand-300'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-brand-300 hover:text-brand-700 hover:bg-brand-50/50'
                  }`}
                >
                  <Link2 className="w-4 h-4" />
                </button>
                {activeToolbarMenu === 'link' && (
                  <div className="absolute right-0 sm:left-0 sm:right-auto top-full mt-1.5 z-30 bg-white border border-slate-200 rounded-xl shadow-lg p-3 w-72">
                    <div className="space-y-2">
                      <label className="text-[11px] font-semibold text-slate-600 block">
                        Insert URL
                      </label>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={linkUrlInput}
                          onChange={(e) => {
                            setLinkUrlInput(e.target.value);
                            if (linkError) setLinkError('');
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleApplyLink(e);
                            }
                          }}
                          placeholder="https://example.com"
                          className="flex-1 min-w-0 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                        />
                        <button
                          type="button"
                          onClick={handleApplyLink}
                          className="px-2.5 py-1.5 text-xs font-semibold bg-brand-600 hover:bg-brand-500 text-white rounded-lg transition-colors cursor-pointer"
                        >
                          Add
                        </button>
                      </div>
                      {linkError && (
                        <p className="text-[11px] text-rose-600 font-medium">{linkError}</p>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Clear Formatting */}
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleClearFormatting();
                }}
                aria-label="Clear formatting"
                title="Clear Formatting"
                className="inline-flex items-center justify-center w-8 h-8 rounded-lg border bg-white text-slate-700 border-slate-200 hover:border-brand-300 hover:text-brand-700 hover:bg-brand-50/50 transition-all cursor-pointer"
              >
                <RemoveFormatting className="w-4 h-4" />
              </button>
            </div>

            {/* Editable Area */}
            <div ref={editorBodyRef} className="relative">
              {selectionToolbar.visible && (
                <div
                  style={{
                    top: `${selectionToolbar.top}px`,
                    left: `${selectionToolbar.left}px`,
                  }}
                  className="absolute z-20 flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl shadow-lg"
                >
                  {[
                    { key: 'bold', cmd: 'bold', label: 'Bold', Icon: Bold },
                    { key: 'italic', cmd: 'italic', label: 'Italic', Icon: Italic },
                    { key: 'underline', cmd: 'underline', label: 'Underline', Icon: Underline },
                    { key: 'strikethrough', cmd: 'strikeThrough', label: 'Strikethrough', Icon: Strikethrough },
                  ].map(({ key, cmd, label, Icon }) => (
                    <button
                      key={key}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        applyEditorCommand(cmd);
                      }}
                      aria-label={label}
                      aria-pressed={activeFormats[key]}
                      className={`inline-flex items-center justify-center w-7 h-7 rounded-lg transition-colors cursor-pointer ${
                        activeFormats[key]
                          ? 'bg-brand-600 text-white'
                          : 'text-slate-700 hover:bg-slate-100 hover:text-brand-700'
                      }`}
                      title={label}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </button>
                  ))}
                </div>
              )}

              {!descriptionHtml && (
                <div className="pointer-events-none absolute top-3 left-3.5 right-3.5 text-[14px] text-slate-400 select-none">
                  Write your mail message here... Use the toolbar or select words to format.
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

        {/* Attachments Field (Image or PDF) */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-[13px] font-semibold text-slate-700">
              Attachments <span className="text-slate-400 font-normal">(Optional)</span>
            </label>
            {extraAttachments.length > 0 && (
              <span className="text-[11px] font-medium tabular-nums text-slate-400">
                {extraAttachments.length} {extraAttachments.length === 1 ? 'file' : 'files'} attached
              </span>
            )}
          </div>

          <div
            onClick={() => extraFileInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingExtraFiles(true);
            }}
            onDragLeave={() => setIsDraggingExtraFiles(false)}
            onDrop={handleExtraFilesDrop}
            role="button"
            aria-label="Upload Image or PDF attachments"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                extraFileInputRef.current?.click();
              }
            }}
            className={`flex items-center gap-3 px-4 py-3 border border-dashed rounded-xl cursor-pointer transition-all group shadow-sm focus:outline-none ${
              errors.attachments
                ? 'border-rose-300 bg-white focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500/50'
                : isDraggingExtraFiles
                  ? 'border-brand-500/50 bg-brand-50/50'
                  : 'border-slate-300 bg-white hover:border-brand-500/50 hover:bg-brand-50/20 focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500/50'
            }`}
          >
            <div className="w-9 h-9 rounded-lg bg-slate-50 border border-slate-200/80 group-hover:bg-white flex items-center justify-center shadow-xs transition-colors flex-shrink-0">
              <Paperclip
                size={16}
                className="text-slate-500 group-hover:text-brand-600 transition-colors"
              />
            </div>
            <div>
              <p className="text-[13px] font-medium text-slate-700 group-hover:text-brand-700 transition-colors">
                Click to attach or drag &amp; drop Image or PDF files
              </p>
              <p className="text-[11px] text-slate-400">
                Supports .pdf, .png, .jpg, .jpeg, .webp, .gif • Up to 10MB per file (15MB total)
              </p>
            </div>
          </div>

          <input
            ref={extraFileInputRef}
            type="file"
            accept={ACCEPTED_EXTRA_ATTACHMENT_TYPES}
            multiple
            onChange={handleExtraFilesChange}
            className="hidden"
          />

          {errors.attachments && (
            <p className="text-xs text-rose-600 font-medium flex items-center gap-1.5">
              <AlertCircle size={13} />
              <span>{errors.attachments}</span>
            </p>
          )}

          {extraAttachments.length > 0 && (
            <div className="space-y-1.5 pt-1">
              {extraAttachments.map((file, idx) => (
                <ExtraAttachmentCard
                  key={`${file.name}-${file.size}-${file.lastModified}-${idx}`}
                  file={file}
                  onRemove={() => removeExtraAttachment(idx)}
                />
              ))}
            </div>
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
