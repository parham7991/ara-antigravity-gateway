export const DEFAULT_PORT = 50999;
export const MARK_BEGIN = '/* ARA-GATEWAY-BEGIN';
export const MARK_END = '/* ARA-GATEWAY-END */';
export const LS_MARK = '/* ARA-GATEWAY-LS */';

/** Markers left by older community patches; their presence means "not pristine". */
export const FOREIGN_MARKERS = ['JEV-HYBRID', 'Jev AnityG-Mode', 'AnityG'];

/** Hard-coded Cloud Code base URL inside language_server.exe. */
export const LS_ORIGINAL_URL = 'https://daily-cloudcode-pa.googleapis.com';

export const ORIG_SUFFIX = '.ara-orig';
export const NEW_SUFFIX = '.ara-new';
export const PREV_SUFFIX = '.ara-prev';

export const TASK_REPAIR = 'ARA Gateway Auto-Repair';
export const TASK_RESIDENT = 'ARA Gateway';
