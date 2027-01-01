window.__ModuleLoader__.load({
  id: '@local/dsh-memory',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const {
      useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore,
    } = React;

    const NS = 'dsh-memory';
    const ENDPOINT = 'dsh-memory';
    const RPC_CHANNEL = '/api';

    const DICTIONARIES = {
      zh: {
        sectionTitle: '长期记忆',
        title: '长期记忆',
        subtitle: 'DSH 在此设备的不同聊天之间记住的偏好和事实。',
        enabledTitle: '在聊天中使用记忆',
        enabledDesc: '开启后，DSH 会在之后的聊天中参考已保存的记忆，可以在你要求时记住或忘掉事情，并允许自动学习。关闭后已保存的记忆会保留，但不会在聊天中使用或自动学习。',
        autoTitle: '自动从聊天中学习',
        autoDesc: '每完成一轮有实际内容的对话后，会额外调用一次当前模型，检查是否有值得保存的长期偏好或事实。明显的简短应答和重复轮次会被跳过；这会消耗额外 token。',
        autoDisabledHint: '请先开启记忆。',
        addTitle: '添加一条记忆',
        addLabel: '记忆内容',
        addPlaceholder: '例如：我更喜欢带代码示例的简洁回答。',
        addButton: '添加',
        adding: '正在添加…',
        listTitle: '已保存的记忆',
        count: '{count} / {max}',
        listHint: '在此 DSH 安装下的所有聊天中共享。',
        emptyTitle: '还没有记忆',
        emptyHint: '可以在上方添加，也可以在任何聊天里说“记住……”。',
        emptyHintOff: '记忆已关闭。开启后，可以在这里添加，也可以在聊天里说“记住……”。',
        addDisabledHint: '记忆已关闭，开启后才能添加记忆或让 DSH 记住事情。',
        edit: '编辑',
        save: '保存',
        saving: '正在保存…',
        cancel: '取消',
        delete: '删除',
        deleting: '正在删除…',
        confirmDelete: '确认删除',
        deleteAll: '全部删除',
        clearConfirm: '清空当前记忆列表？旧备份和聊天记录仍可能保留原文。',
        clearConfirmButton: '全部删除',
        chars: '{count} / {max} 字符',
        source_manual: '手动添加',
        source_chat: '从聊天保存',
        source_auto: '自动学习',
        addedAt: '添加于 {date}',
        updatedAt: '更新于 {date}',
        loading: '正在加载记忆…',
        retry: '重试',
        loadError: '无法加载记忆：{message}',
        actionError: '操作失败：{message}',
        duplicateNotice: '这条记忆已经存在。',
        limitReached: '记忆已达数量或字数上限，请先删除或缩短已有记忆。',
        learning: '正在从上一轮对话中提炼记忆…',
        lastErrorTitle: '自动学习失败',
        lastErrorMeta: '最近尝试：{date}',
        footer: '记忆保存在本机的 DSH 数据目录中，并在此 DSH 安装下的所有聊天中共享。请勿保存密码、API 密钥等敏感凭据。',
        unknownError: '发生了未知错误。',
        err_limit_full: '记忆数量已达上限，请先删除一条再添加。',
        err_char_limit: '记忆总字数已达上限，请先缩短或删除已有记忆。',
        err_too_long: '单条记忆太长了，请缩短后再保存。',
        err_empty: '记忆内容不能为空。',
        err_not_found: '这条记忆已经不存在，可能已被删除。',
        err_duplicate: '同样的内容已经存在于另一条记忆中。',
        err_confirmation_required: '这个操作需要确认。',
        err_disabled: '记忆当前已关闭。',
        err_unsupported: '不支持的操作。',
        err_bad_request: '请求内容不完整。',
        err_internal: 'DSH 内部处理失败，请稍后再试。',
        err_reloading: '记忆插件正在重载，请稍后重试。',
        err_write_failed: '保存记忆失败；原有数据没有被修改。请检查磁盘空间和文件权限后重试。',
        err_store_unavailable: '记忆文件当前不可用，请先重试读取或修复文件。',
        err_store_corrupt: '记忆文件当前无法读取，请先恢复或重新开始。',
        err_store_read_denied: '读取记忆文件时权限不足。请修复文件权限后重试。',
        err_store_read_failed: '读取记忆文件失败。请检查磁盘或路径后重试。',
        err_store_unsupported_version: '记忆文件版本较新，当前插件无法读取；原始文件已保留。',
        err_backup_unavailable: '没有可用的上一份备份，无法恢复。',
        err_backup_failed: '无法备份原始文件，因此没有覆盖原文件。请检查磁盘空间和文件权限。',
        err_not_corrupt: '当前不需要恢复。',
        err_store_busy: '另一个 DSH 进程正在写入记忆文件，请稍后重试；本次没有覆盖任何数据。',
        err_lock_failed: '无法获取记忆文件的写入锁，本次没有修改数据。请稍后重试。',
        err_preferences_write_failed: '无法保存隐私开关，原设置没有改变。请检查磁盘空间和文件权限后重试。',
        err_preferences_unavailable: '无法确认隐私开关，为避免未经同意使用记忆或调用模型，记忆与自动学习已暂按关闭处理。',
        err_preferences_invalid: '隐私开关文件内容无效，为避免未经同意使用记忆或调用模型，记忆与自动学习已暂按关闭处理。',
        storeUnavailableTitle: '无法读取记忆文件',
        storeCorruptTitle: '记忆文件无法读取',
        storeRecoveryHint: '为避免覆盖有效数据，DSH 在文件恢复可读前不会写入它。',
        storeNoOriginalBackup: '无法为损坏的文件创建备份，因此不会覆盖当前文件。请检查磁盘空间和权限后重试。',
        storeNoValidBackup: '损坏文件的原始备份已保留，但没有可用的上一份有效备份，无法从备份恢复。',
        storeBackupRotateWarning: '最新记忆已保存，但上一代备份未能更新，可能没有可靠的上一份备份。',
        preferencesUnavailableTitle: '隐私开关无法确认',
        preferencesUnavailableDesc: '偏好文件缺失、损坏或无法读取。为避免未经同意使用记忆或调用模型，记忆与自动学习已暂按关闭处理；修复数据文件后，请在设置中明确重新开启。',
        preferencesMirrorWarning: '隐私开关已安全保存，但兼容旧版的主文件镜像未能更新；当前会话仍按最新开关执行。',
        storeReset: '重新开始（空记忆）',
        storeRestore: '从上一份备份恢复',
        storeResetConfirm: '原始文件的备份已保留。确定要用空记忆重新开始吗？这会替换当前文件；当前的“在聊天中使用记忆”和“自动学习”开关会保留，不会采用空状态或旧备份中的开关。',
        storeRestoreConfirm: '将用上一份可用备份恢复记忆并替换当前文件；损坏的原始文件仍会保留备份。恢复只带回记忆内容，当前的隐私开关会保留，不会采用旧备份中的开关。',
        editLabel: '编辑记忆内容',
        editMemoryAria: '编辑记忆：{text}',
        deleteMemoryAria: '删除记忆：{text}',
        confirmDeleteMemoryAria: '确认删除记忆：{text}',
        saveEditAria: '保存对记忆的修改：{text}',
        cancelEdit: '取消编辑',
        cancelDelete: '取消删除',
        viewing: '已开启',
        off: '已关闭',
        toggleLabel: '在聊天中使用记忆',
        autoToggleLabel: '自动从聊天中学习',
        memoryActionsLabel: '记忆操作',
        dismiss: '忽略',
      },
      en: {
        sectionTitle: 'Memory',
        title: 'Memory',
        subtitle: 'Facts and preferences DSH remembers across chats on this device.',
        enabledTitle: 'Use memory in chats',
        enabledDesc: 'When on, DSH can use saved memories in later chats, remember or forget things when you ask, and learn automatically. When off, saved memories are kept but are not used and automatic learning stops.',
        autoTitle: 'Learn automatically from chats',
        autoDesc: 'After each completed turn with meaningful content, asks the current model whether the conversation contains durable preferences or facts worth saving. Trivial replies and duplicate turns are skipped; this makes one extra model request and uses additional tokens.',
        autoDisabledHint: 'Turn on memory first.',
        addTitle: 'Add a memory',
        addLabel: 'Memory text',
        addPlaceholder: 'For example: I prefer concise answers with code examples.',
        addButton: 'Add',
        adding: 'Adding…',
        listTitle: 'Saved memories',
        count: '{count} / {max}',
        listHint: 'Shared across all chats in this DSH installation.',
        emptyTitle: 'No memories yet',
        emptyHint: 'Add one above, or say “Remember that…” in any chat.',
        emptyHintOff: 'Memory is off. Turn it on to add a memory here or say “Remember that…” in a chat.',
        addDisabledHint: 'Memory is off. Turn it on to add memories or ask DSH to remember something.',
        edit: 'Edit',
        save: 'Save',
        saving: 'Saving…',
        cancel: 'Cancel',
        delete: 'Delete',
        deleting: 'Deleting…',
        confirmDelete: 'Confirm delete',
        deleteAll: 'Delete all',
        clearConfirm: 'Clear the current memory list? Backups and chat history may still contain copies.',
        clearConfirmButton: 'Delete all',
        chars: '{count} / {max} characters',
        source_manual: 'Added by you',
        source_chat: 'Saved from chat',
        source_auto: 'Learned from chat',
        addedAt: 'Added {date}',
        updatedAt: 'Updated {date}',
        loading: 'Loading memories…',
        retry: 'Retry',
        loadError: 'Could not load memories: {message}',
        actionError: 'Could not complete that action: {message}',
        duplicateNotice: 'That memory already exists.',
        limitReached: 'The memory count or text limit is full. Delete or shorten an existing memory first.',
        learning: 'Checking the latest turn for memories…',
        lastErrorTitle: 'Automatic learning failed',
        lastErrorMeta: 'Last attempt: {date}',
        footer: 'Memories are stored locally in the DSH data folder and shared across every chat in this DSH installation. Do not save passwords, API keys, or other secrets.',
        unknownError: 'Something went wrong.',
        err_limit_full: 'The memory list is full. Delete a memory before adding another.',
        err_char_limit: 'The memory text limit is full. Shorten or delete existing memories first.',
        err_too_long: 'That memory is too long. Shorten it before saving.',
        err_empty: 'Memory text cannot be empty.',
        err_not_found: 'That memory no longer exists; it may have been deleted.',
        err_duplicate: 'Another memory already contains that text.',
        err_confirmation_required: 'That action needs confirmation.',
        err_disabled: 'Memory is currently turned off.',
        err_unsupported: 'That operation is not supported.',
        err_bad_request: 'The request is incomplete.',
        err_internal: 'DSH could not complete that operation. Try again.',
        err_reloading: 'The memory plugin is reloading. Try again in a moment.',
        err_write_failed: 'Could not save memories; the existing data was left unchanged. Check disk space and file permissions, then try again.',
        err_store_unavailable: 'The memory file is currently unavailable. Retry reading it or repair the file first.',
        err_store_corrupt: 'The memory file cannot be read. Restore it or start fresh first.',
        err_store_read_denied: 'Permission was denied while reading the memory file. Fix the file permissions and try again.',
        err_store_read_failed: 'Reading the memory file failed. Check the disk or path and try again.',
        err_store_unsupported_version: 'The memory file uses a newer format than this plugin supports. The original file was kept.',
        err_backup_unavailable: 'No valid previous backup is available to restore.',
        err_backup_failed: 'The original file could not be backed up, so it was not overwritten. Check disk space and permissions.',
        err_not_corrupt: 'No recovery is needed right now.',
        err_store_busy: 'Another DSH process is writing the memory file. Try again shortly; nothing was overwritten.',
        err_lock_failed: 'Could not acquire the memory file write lock. Nothing was changed; try again shortly.',
        err_preferences_write_failed: 'Could not save the privacy settings; the existing settings were left unchanged. Check disk space and file permissions, then try again.',
        err_preferences_unavailable: 'The privacy settings could not be verified. To avoid using memories or calling the model without your permission, memory and automatic learning are treated as off.',
        err_preferences_invalid: 'The privacy settings file is invalid. To avoid using memories or calling the model without your permission, memory and automatic learning are treated as off.',
        storeUnavailableTitle: 'Could not read the memory file',
        storeCorruptTitle: 'Memory file needs recovery',
        storeRecoveryHint: 'To avoid overwriting valid data, DSH will not write to this file until it is readable.',
        storeNoOriginalBackup: 'A backup of the damaged file could not be created, so the original was left untouched. Check disk space and permissions and try again.',
        storeNoValidBackup: 'A copy of the damaged file was kept, but there is no valid previous backup to restore.',
        storeBackupRotateWarning: 'The latest memories were saved, but the previous backup could not be rotated. There may be no reliable previous backup.',
        preferencesUnavailableTitle: 'Privacy settings could not be verified',
        preferencesUnavailableDesc: 'The preferences file is missing, damaged, or unreadable. To avoid using memories or calling the model without your permission, memory and automatic learning are treated as off. After repairing the data files, explicitly turn them on in the settings.',
        preferencesMirrorWarning: 'The privacy settings were saved safely, but the compatibility mirror in the memory file could not be updated. The current session still follows the latest settings.',
        storeReset: 'Start over with empty memories',
        storeRestore: 'Restore previous backup',
        storeResetConfirm: 'The original file has been backed up. Start over with empty memories? This replaces the current file. The current “Use memory in chats” and “Learn automatically from chats” switches are kept; switches from the empty state or an old backup are not used.',
        storeRestoreConfirm: 'Restore memories from the last valid backup and replace the current file? The damaged original stays backed up. Recovery only brings back memory content; your current privacy switches are kept, not the switches from the old backup.',
        editLabel: 'Edit memory text',
        editMemoryAria: 'Edit memory: {text}',
        deleteMemoryAria: 'Delete memory: {text}',
        confirmDeleteMemoryAria: 'Confirm deleting memory: {text}',
        saveEditAria: 'Save changes to memory: {text}',
        cancelEdit: 'Cancel editing',
        cancelDelete: 'Cancel deleting',
        viewing: 'On',
        off: 'Off',
        toggleLabel: 'Use memory in chats',
        autoToggleLabel: 'Learn automatically from chats',
        memoryActionsLabel: 'Memory actions',
        dismiss: 'Dismiss',
      },
    };

    const CSS = `
.dshmem-page, .dshmem-page * { box-sizing: border-box; }
.dshmem-page {
  display: flex; flex-direction: column; gap: 18px;
  min-width: 0; padding: 4px 0 28px;
  color: var(--dsw-alias-label-primary);
  font-size: 14px; line-height: 1.55;
}
.dshmem-header { display: flex; flex-direction: column; gap: 5px; }
.dshmem-title { margin: 0; font-size: 22px; line-height: 1.3; font-weight: 600; letter-spacing: -0.01em; }
.dshmem-subtitle { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 13px; }
.dshmem-card {
  display: flex; flex-direction: column; gap: 14px; min-width: 0;
  padding: 16px; border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 12px; background: var(--dsw-alias-bg-layer-1);
}
.dshmem-card-body { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.dshmem-row { display: flex; align-items: flex-start; justify-content: space-between; gap: 20px; }
.dshmem-row + .dshmem-row { padding-top: 14px; border-top: 1px solid var(--dsw-alias-border-l1); }
.dshmem-row-copy { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.dshmem-label { margin: 0; font-size: 14px; font-weight: 600; line-height: 1.45; }
.dshmem-desc { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 12.5px; line-height: 1.55; }
.dshmem-switch {
  position: relative; flex: none; width: 40px; height: 24px; margin-top: 1px; padding: 0;
  border: 1px solid var(--dsw-alias-border-l2); border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2); cursor: pointer;
  transition: background 160ms ease, border-color 160ms ease;
}
.dshmem-switch::after {
  content: ""; position: absolute; top: 3px; left: 3px; width: 16px; height: 16px;
  border-radius: 50%; background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
  transition: transform 160ms ease;
}
.dshmem-switch[aria-checked="true"] { background: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); }
.dshmem-switch[aria-checked="true"]::after { transform: translateX(16px); }
.dshmem-switch:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 3px; }
.dshmem-switch:disabled { opacity: 0.42; cursor: not-allowed; }
.dshmem-section-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.dshmem-section-title { margin: 0; font-size: 14px; font-weight: 600; }
.dshmem-section-hint { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.dshmem-count {
  display: inline-flex; align-items: center; justify-content: center;
  padding: 1px 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary);
  font-size: 12px; line-height: 20px; white-space: nowrap;
}
.dshmem-form { display: flex; flex-direction: column; gap: 10px; }
.dshmem-textarea {
  display: block; width: 100%; min-height: 68px; resize: vertical;
  padding: 10px 12px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 10px;
  background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary);
  font: inherit; line-height: 1.5; outline: none;
}
.dshmem-textarea::placeholder { color: var(--dsw-alias-label-secondary); opacity: 0.72; }
.dshmem-textarea:focus-visible { border-color: var(--dsw-alias-brand-primary); outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: -1px; }
.dshmem-textarea:disabled { opacity: 0.6; }
.dshmem-form-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.dshmem-charcount { color: var(--dsw-alias-label-secondary); font-size: 12px; font-variant-numeric: tabular-nums; }
.dshmem-buttons { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.dshmem-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  min-height: 32px; padding: 0 12px; border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary);
  font: inherit; font-size: 13px; font-weight: 500; line-height: 1.2; white-space: nowrap; cursor: pointer;
}
.dshmem-btn:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); }
.dshmem-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.dshmem-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.dshmem-btn-primary { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); }
.dshmem-btn-ghost { border-color: transparent; background: transparent; color: var(--dsw-alias-label-secondary); }
.dshmem-btn-ghost:hover:not(:disabled) { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); }
.dshmem-btn-danger { color: var(--dsw-alias-state-error-primary); border-color: var(--dsw-alias-border-l2); }
.dshmem-btn-danger:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); }
.dshmem-btn-ghost.dshmem-btn-danger { border-color: transparent; background: transparent; }
.dshmem-btn-ghost.dshmem-btn-danger:hover:not(:disabled) { border-color: transparent; background: var(--dsw-alias-bg-layer-2); }
.dshmem-btn-danger-solid { color: var(--dsw-alias-state-error-primary); border-color: var(--dsw-alias-state-error-primary); }
.dshmem-list { display: flex; flex-direction: column; gap: 8px; margin: 0; padding: 0; list-style: none; }
.dshmem-item {
  display: flex; flex-direction: column; gap: 10px; min-width: 0;
  padding: 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px;
  background: var(--dsw-alias-bg-base);
}
.dshmem-item-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; }
.dshmem-item-text { margin: 0; min-width: 0; font-size: 13.5px; line-height: 1.55; overflow-wrap: anywhere; white-space: pre-wrap; }
.dshmem-item-meta { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.5; }
.dshmem-item-editor { display: flex; flex-direction: column; gap: 10px; }
.dshmem-empty {
  display: flex; flex-direction: column; align-items: center; gap: 6px;
  padding: 28px 16px; border: 1px dashed var(--dsw-alias-border-l2); border-radius: 10px;
  background: var(--dsw-alias-bg-base); text-align: center;
}
.dshmem-empty-icon {
  display: inline-flex; align-items: center; justify-content: center;
  width: 44px; height: 44px; margin-bottom: 2px; border-radius: 50%;
  background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-brand-primary);
}
.dshmem-empty-title { margin: 0; font-size: 14px; font-weight: 600; }
.dshmem-empty-hint { margin: 0; max-width: 420px; color: var(--dsw-alias-label-secondary); font-size: 12.5px; }
.dshmem-alert {
  display: flex; align-items: flex-start; justify-content: space-between; gap: 12px;
  padding: 10px 12px; border: 1px solid var(--dsw-alias-state-error-primary); border-left-width: 3px;
  border-radius: 8px; background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary); font-size: 12.5px; line-height: 1.5;
}
.dshmem-alert-copy { display: flex; flex-direction: column; gap: 2px; min-width: 0; overflow-wrap: anywhere; }
.dshmem-alert-title { font-weight: 600; color: var(--dsw-alias-state-error-primary); }
.dshmem-alert-detail { color: var(--dsw-alias-label-secondary); font-size: 12px; }
.dshmem-notice { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 12.5px; }
.dshmem-notice-strong { color: var(--dsw-alias-state-warn-primary); }
.dshmem-feedback { display: flex; flex-direction: column; gap: 8px; outline: none; }
.dshmem-warnings { display: flex; flex-direction: column; gap: 8px; }
.dshmem-progress { display: flex; flex-direction: column; gap: 6px; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.dshmem-progress-track { height: 3px; overflow: hidden; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); }
.dshmem-progress-bar {
  display: block; width: 34%; height: 100%; border-radius: inherit;
  background: var(--dsw-alias-brand-primary);
  animation: dshmem-slide 1.4s ease-in-out infinite;
}
.dshmem-footer { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.6; }
.dshmem-clear-confirm {
  display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
  padding: 10px 12px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 10px;
  background: var(--dsw-alias-bg-layer-2);
}
.dshmem-loading { padding: 30px 0; color: var(--dsw-alias-label-secondary); font-size: 13px; text-align: center; }
.dshmem-centered { padding: 24px 0; }
.dshmem-spacer { flex: 1 1 auto; }
@keyframes dshmem-slide { 0% { transform: translateX(-110%); } 100% { transform: translateX(330%); } }
@media (max-width: 560px) {
  .dshmem-card { padding: 14px; }
  .dshmem-row { gap: 14px; }
  .dshmem-item-top { flex-direction: column; }
  .dshmem-item-top > .dshmem-buttons { width: 100%; }
}
@media (prefers-reduced-motion: reduce) {
  .dshmem-switch, .dshmem-switch::after { transition: none; }
  .dshmem-progress-bar { width: 100%; opacity: 0.6; animation: none; }
}
`;

    function MemoryIcon({ size = 16 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        'aria-hidden': true, focusable: 'false', style: { display: 'block' },
      },
      h('path', {
        d: 'M6.5 4.5h11A1.5 1.5 0 0 1 19 6v14.2c0 .62-.7.98-1.2.6L12 16.2l-5.8 4.6c-.5.38-1.2.02-1.2-.6V6a1.5 1.5 0 0 1 1.5-1.5Z',
        stroke: 'currentColor', strokeWidth: 1.7, strokeLinejoin: 'round',
      }),
      h('path', {
        d: 'M12 7.3l1.1 2.25 2.48.36-1.79 1.75.42 2.47L12 12.96l-2.21 1.17.42-2.47-1.79-1.75 2.48-.36L12 7.3Z',
        fill: 'currentColor',
      }));
    }

    function translateOrRaw(t, key, fallback) {
      const value = t(key);
      return value === key ? fallback : value;
    }

    function createMemoryPage(ctx) {
      const t = ctx.locale.bind(NS);

      async function rpc(method, payload, signal) {
        let result;
        try {
          result = await ctx.connection.rpc.call(RPC_CHANNEL, ENDPOINT, { method, payload }, signal);
        } catch (cause) {
          const error = new Error(cause instanceof Error ? cause.message : String(cause));
          error.code = 'connection';
          throw error;
        }
        if (!result || result.ok !== true) {
          const error = new Error(result?.error?.message || 'Memory request failed.');
          error.code = result?.error?.code || 'internal';
          throw error;
        }
        return result.value;
      }

      return function MemoryPage() {
        const locale = useSyncExternalStore(
          useCallback(listener => ctx.locale.subscribe(listener), []),
          useCallback(() => ctx.locale.getSnapshot(), []),
        );
        const t = ctx.locale.bind(NS);
        const [state, setState] = useState(null);
        const [loadError, setLoadError] = useState(null);
        const [actionError, setActionError] = useState(null);
        const [notice, setNotice] = useState(null);
        const [busy, setBusy] = useState('');
        const [draft, setDraft] = useState('');
        const [editing, setEditing] = useState(null);
        const [pendingDelete, setPendingDelete] = useState(null);
        const [confirmClear, setConfirmClear] = useState(false);
        const [pendingRecovery, setPendingRecovery] = useState(null);
        const baseId = useId();
        const aliveRef = useRef(true);
        const controllersRef = useRef(new Set());
        const editInputRef = useRef(null);
        const addInputRef = useRef(null);
        const feedbackRef = useRef(null);
        const focusTargetRef = useRef(null);
        const actionRefs = useRef(new Map());
        const busyRef = useRef(false);
        const stateSeqRef = useRef(0);

        let pollDelay = 0;
        if (state && (!state.store || state.store.status === 'ready')) {
          if (state.runtime && (state.runtime.pending > 0 || state.runtime.extracting)) pollDelay = 2000;
          else if (state.settings && state.settings.enabled && state.settings.autoExtract) pollDelay = 4000;
          else pollDelay = 15000;
        }

        const describeError = useCallback((error) => {
          const code = error && typeof error.code === 'string' ? error.code : '';
          if (code) {
            const label = translateOrRaw(t, `err_${code}`, '');
            if (label) return label;
          }
          if (error && typeof error.message === 'string' && error.message.trim()) {
            return error.message.trim();
          }
          return t('unknownError');
        }, [locale.revision]);

        const dateLabel = useCallback((value, withTime = false) => {
          if (!Number.isFinite(value)) return '';
          try {
            const options = withTime
              ? { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }
              : { year: 'numeric', month: 'short', day: 'numeric' };
            return new Intl.DateTimeFormat(locale.active || 'en', options).format(new Date(value));
          } catch {
            return '';
          }
        }, [locale.revision]);

        const applySnapshot = useCallback((next) => {
          setState(prev => (
            prev && next && prev.revision === next.revision && prev.store?.status === next.store?.status
              ? prev
              : next
          ));
        }, []);

        const refresh = useCallback(async (silent = false) => {
          const seq = ++stateSeqRef.current;
          const controller = new AbortController();
          controllersRef.current.add(controller);
          try {
            const next = await rpc('state', {}, controller.signal);
            if (!aliveRef.current || seq !== stateSeqRef.current) return;
            applySnapshot(next);
            setLoadError(null);
          } catch (error) {
            if (aliveRef.current && seq === stateSeqRef.current && !silent) setLoadError(error);
          } finally {
            controllersRef.current.delete(controller);
          }
        }, [applySnapshot]);

        useEffect(() => {
          aliveRef.current = true;
          void refresh(false);
          return () => {
            aliveRef.current = false;
            for (const controller of controllersRef.current) controller.abort();
            controllersRef.current.clear();
            busyRef.current = false;
          };
        }, [refresh]);

        useEffect(() => {
          if (!state || pollDelay <= 0) return undefined;
          let cancelled = false;
          let timer;
          const tick = async () => {
            if (cancelled) return;
            try {
              const visible = typeof document === 'undefined' || document.visibilityState === 'visible';
              if (visible && !busyRef.current) await refresh(true);
            } finally {
              if (!cancelled) timer = setTimeout(tick, pollDelay);
            }
          };
          timer = setTimeout(tick, pollDelay);
          const onVisibility = () => {
            if (typeof document !== 'undefined' && document.visibilityState === 'visible' && !busyRef.current) {
              void refresh(true);
            }
          };
          if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);
          return () => {
            cancelled = true;
            clearTimeout(timer);
            if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility);
          };
        }, [pollDelay, refresh]);

        useLayoutEffect(() => {
          if (editing && editInputRef.current) editInputRef.current.focus();
        }, [editing?.id]);

        useEffect(() => {
          if (!actionError && !notice) return;
          const node = feedbackRef.current;
          if (!node) return;
          node.scrollIntoView?.({ block: 'nearest' });
          if (actionError) node.focus?.({ preventScroll: true });
        }, [actionError, notice]);

        useLayoutEffect(() => {
          const target = focusTargetRef.current;
          if (!target) return;
          focusTargetRef.current = null;
          const node = target === 'add' ? addInputRef.current : actionRefs.current.get(target);
          if (node && !node.disabled) node.focus();
        }, [state, editing, pendingDelete, busy]);

        const run = async (key, method, payload, onSuccess) => {
          if (!aliveRef.current || busyRef.current) return;
          busyRef.current = true;
          setBusy(key);
          setActionError(null);
          setNotice(null);
          const controller = new AbortController();
          controllersRef.current.add(controller);
          try {
            const result = await rpc(method, payload, controller.signal);
            if (!aliveRef.current) return;
            if (onSuccess) onSuccess(result);
            try {
              const seq = ++stateSeqRef.current;
              const next = await rpc('state', {}, controller.signal);
              if (aliveRef.current && seq === stateSeqRef.current) {
                applySnapshot(next);
                setLoadError(null);
              }
            } catch (refreshError) {
              if (aliveRef.current) setLoadError(refreshError);
            }
          } catch (error) {
            if (aliveRef.current) setActionError(error);
          } finally {
            controllersRef.current.delete(controller);
            busyRef.current = false;
            if (aliveRef.current) setBusy('');
          }
        };

        const submitAdd = () => {
          const content = draft.trim();
          if (!content || busyRef.current) return;
          void run('add', 'add', { content }, (result) => {
            if (result?.status === 'duplicate') {
              setNotice(t('duplicateNotice'));
              return;
            }
            setDraft('');
            focusTargetRef.current = 'add';
          });
        };

        const startEdit = (memory) => {
          setNotice(null);
          setActionError(null);
          setPendingDelete(null);
          setEditing({ id: memory.id, content: memory.content });
        };

        const saveEdit = () => {
          if (!editing || busyRef.current) return;
          const content = editing.content.trim();
          if (!content) return;
          const id = editing.id;
          void run(`update:${id}`, 'update', { id, content }, () => {
            focusTargetRef.current = `edit:${id}`;
            setEditing(null);
          });
        };

        const removeMemory = (memory) => {
          if (busyRef.current) return;
          const id = memory.id;
          void run(`delete:${id}`, 'delete', { id }, () => {
            setPendingDelete(null);
            if (editing && editing.id === id) setEditing(null);
            focusTargetRef.current = 'add';
          });
        };

        const clearAll = () => {
          if (busyRef.current) return;
          void run('clear', 'clear', { confirm: true }, () => {
            setConfirmClear(false);
            setPendingDelete(null);
            setEditing(null);
            focusTargetRef.current = 'add';
          });
        };

        const toggle = (payload, key, onSuccess) => {
          if (busyRef.current) return;
          void run(key, 'config', payload, () => {
            if (payload.enabled === false) {
              setEditing(null);
              setPendingDelete(null);
              setConfirmClear(false);
              setActionError(null);
              setNotice(null);
            }
            if (onSuccess) onSuccess();
          });
        };

        const retryInitialLoad = () => {
          if (busyRef.current) return;
          busyRef.current = true;
          setBusy('retry');
          void refresh(false).finally(() => {
            busyRef.current = false;
            if (aliveRef.current) setBusy('');
          });
        };

        const renderFeedback = () => h('div', {
          ref: feedbackRef,
          className: 'dshmem-feedback',
          tabIndex: actionError ? -1 : undefined,
        },
          actionError
            ? h('div', { className: 'dshmem-alert', role: 'alert' },
              h('span', { className: 'dshmem-alert-copy' }, t('actionError', { message: describeError(actionError) })),
              h('button', {
                type: 'button', className: 'dshmem-btn dshmem-btn-ghost', onClick: () => setActionError(null),
              }, t('dismiss')),
            )
            : null,
          notice
            ? h('p', { className: 'dshmem-notice', role: 'status' }, notice)
            : null,
        );

        const renderWarnings = () => {
          const rows = [];
          const preferences = state?.preferences;
          const store = state?.store ?? { status: 'ready' };
          if (preferences && preferences.status !== 'ok') {
            rows.push(h('div', { key: 'preferences-unavailable', className: 'dshmem-alert', role: 'status' },
              h('div', { className: 'dshmem-alert-copy' },
                h('span', { className: 'dshmem-alert-title' }, t('preferencesUnavailableTitle')),
                h('span', { className: 'dshmem-alert-detail' }, t('preferencesUnavailableDesc')),
              ),
            ));
          } else if (preferences?.mirrorError) {
            rows.push(h('p', { key: 'preferences-mirror', className: 'dshmem-notice dshmem-notice-strong', role: 'status' },
              t('preferencesMirrorWarning')));
          }
          if (store.status === 'ready' && store.backupError) {
            rows.push(h('p', { key: 'backup-rotate', className: 'dshmem-notice dshmem-notice-strong', role: 'status' },
              t('storeBackupRotateWarning')));
          }
          if (store.status === 'corrupt' && store.originalBackedUp === true && store.backupAvailable !== true) {
            rows.push(h('p', { key: 'backup-unavailable', className: 'dshmem-notice dshmem-notice-strong', role: 'status' },
              t('storeNoValidBackup')));
          }
          return rows.length > 0 ? h('div', { className: 'dshmem-warnings' }, ...rows) : null;
        };

        if (!state) {
          return h('div', { className: 'dshmem-page' },
            h('style', null, CSS),
            h('div', { className: 'dshmem-header' },
              h('h2', { className: 'dshmem-title' }, t('title')),
              h('p', { className: 'dshmem-subtitle' }, t('subtitle')),
            ),
            loadError
              ? h('div', { className: 'dshmem-alert', role: 'alert' },
                h('div', { className: 'dshmem-alert-copy' },
                  h('span', { className: 'dshmem-alert-title' }, t('loadError', { message: describeError(loadError) })),
                ),
                h('button', {
                  type: 'button', className: 'dshmem-btn', disabled: Boolean(busy),
                  onClick: retryInitialLoad,
                }, t('retry')),
              )
              : h('div', { className: 'dshmem-loading', role: 'status' }, t('loading')),
          );
        }

        const store = state.store ?? { status: 'ready' };
        if (store.status !== 'ready') {
          const recoveryHeadingId = `${baseId}-store-recovery`;
          const title = store.status === 'corrupt' ? t('storeCorruptTitle') : t('storeUnavailableTitle');
          const detail = translateOrRaw(t, `err_${store.code}`, '')
            || (typeof store.message === 'string' && store.message.trim() ? store.message.trim() : t('unknownError'));
          const canRestore = store.status === 'corrupt' && store.originalBackedUp === true && store.backupAvailable === true;
          const canReset = store.status === 'corrupt' && store.originalBackedUp === true;
          const retryStore = () => {
            if (busyRef.current) return;
            void run('reload-store', 'reload', {}, () => setPendingRecovery(null));
          };
          const confirmRecovery = () => {
            if (busyRef.current) return;
            if (pendingRecovery === 'restore') {
              void run('restore-backup', 'restoreBackup', { confirm: true }, () => setPendingRecovery(null));
            } else if (pendingRecovery === 'reset') {
              void run('reset-store', 'resetCorrupt', { confirm: true }, () => setPendingRecovery(null));
            }
          };
          const confirmingRestore = pendingRecovery === 'restore';
          const confirmingReset = pendingRecovery === 'reset';
          return h('div', { className: 'dshmem-page' },
            h('style', null, CSS),
            h('div', { className: 'dshmem-header' },
              h('h2', { className: 'dshmem-title' }, t('title')),
              h('p', { className: 'dshmem-subtitle' }, t('subtitle')),
            ),
            renderFeedback(),
            renderWarnings(),
            loadError
              ? h('div', { className: 'dshmem-alert', role: 'alert' },
                h('div', { className: 'dshmem-alert-copy' },
                  h('span', { className: 'dshmem-alert-title' }, t('loadError', { message: describeError(loadError) })),
                ),
                h('button', {
                  type: 'button', className: 'dshmem-btn', disabled: Boolean(busy), onClick: retryStore,
                }, t('retry')),
              )
              : null,
            h('section', { className: 'dshmem-card', 'aria-labelledby': recoveryHeadingId },
              h('div', { className: 'dshmem-card-body' },
                h('h3', { id: recoveryHeadingId, className: 'dshmem-section-title' }, title),
                h('p', { className: 'dshmem-desc' }, detail),
                h('p', { className: 'dshmem-desc' }, t('storeRecoveryHint')),
              ),
              store.status === 'corrupt' && store.originalBackedUp !== true
                ? h('p', { className: 'dshmem-notice dshmem-notice-strong', role: 'status' }, t('storeNoOriginalBackup'))
                : null,
              confirmingRestore || confirmingReset
                ? h('div', { className: 'dshmem-clear-confirm' },
                  h('span', { className: 'dshmem-desc' }, confirmingRestore ? t('storeRestoreConfirm') : t('storeResetConfirm')),
                  h('div', { className: 'dshmem-buttons' },
                    h('button', {
                      type: 'button', className: 'dshmem-btn', disabled: Boolean(busy),
                      onClick: () => setPendingRecovery(null),
                    }, t('cancel')),
                    h('button', {
                      type: 'button',
                      className: confirmingReset
                        ? 'dshmem-btn dshmem-btn-danger-solid'
                        : 'dshmem-btn dshmem-btn-primary',
                      disabled: Boolean(busy), onClick: confirmRecovery,
                    }, confirmingReset ? t('storeReset') : t('storeRestore')),
                  ),
                )
                : h('div', { className: 'dshmem-buttons' },
                  h('button', {
                    type: 'button', className: 'dshmem-btn dshmem-btn-primary', disabled: Boolean(busy),
                    onClick: retryStore,
                  }, t('retry')),
                  canRestore
                    ? h('button', {
                      type: 'button', className: 'dshmem-btn', disabled: Boolean(busy),
                      onClick: () => setPendingRecovery('restore'),
                    }, t('storeRestore'))
                    : null,
                  canReset
                    ? h('button', {
                      type: 'button', className: 'dshmem-btn dshmem-btn-danger', disabled: Boolean(busy),
                      onClick: () => setPendingRecovery('reset'),
                    }, t('storeReset'))
                    : null,
                ),
            ),
            h('p', { className: 'dshmem-footer' }, t('footer')),
          );
        }

        const { settings, memories, limits, meta, runtime } = state;
        const totalChars = memories.reduce((total, memory) => total + memory.content.length, 0);
        const addLimitReached = memories.length >= limits.maxMemories || totalChars >= limits.maxChars;
        const learning = runtime && (runtime.pending > 0 || runtime.extracting);
        const enabledTitleId = `${baseId}-enabled-title`;
        const enabledDescId = `${baseId}-enabled-desc`;
        const autoTitleId = `${baseId}-auto-title`;
        const autoDescId = `${baseId}-auto-desc`;
        const addCountId = `${baseId}-add-count`;
        const addHintId = `${baseId}-add-hint`;
        const editCountId = `${baseId}-edit-count`;
        const addDescribedBy = !settings.enabled || addLimitReached
          ? `${addCountId} ${addHintId}`
          : addCountId;
        const excerpt = (text) => {
          const flat = text.replace(/\s+/gu, ' ').trim();
          return flat.length > 42 ? `${flat.slice(0, 42)}…` : flat;
        };
        const actionRef = (key) => (node) => {
          if (node) actionRefs.current.set(key, node);
          else actionRefs.current.delete(key);
        };

        const switchButton = ({ checked, labelId, descId, disabled, onClick }) => h('button', {
          type: 'button', role: 'switch', 'aria-checked': checked,
          'aria-labelledby': labelId, 'aria-describedby': descId,
          className: 'dshmem-switch', disabled: disabled || Boolean(busy), onClick,
        });

        const listItems = memories.map((memory) => {
          const isEditing = editing && editing.id === memory.id;
          const isDeleting = pendingDelete === memory.id && !isEditing;
          const edited = Math.abs(memory.updatedAt - memory.createdAt) > 1000;
          const short = excerpt(memory.content);
          return h('li', { key: memory.id, className: 'dshmem-item' },
            isEditing
              ? h('div', { className: 'dshmem-item-editor' },
                h('textarea', {
                  ref: editInputRef,
                  className: 'dshmem-textarea',
                  value: editing.content,
                  maxLength: limits.maxItemChars,
                  rows: 3,
                  'aria-label': t('editLabel'),
                  'aria-describedby': editCountId,
                  disabled: busy === `update:${memory.id}`,
                  onChange: (event) => setEditing({ id: memory.id, content: event.target.value }),
                  onKeyDown: (event) => {
                    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
                      event.preventDefault();
                      saveEdit();
                    } else if (event.key === 'Escape') {
                      event.preventDefault();
                      focusTargetRef.current = `edit:${memory.id}`;
                      setEditing(null);
                    }
                  },
                }),
                h('div', { className: 'dshmem-form-foot' },
                  h('span', { id: editCountId, className: 'dshmem-charcount' }, t('chars', { count: editing.content.trim().length, max: limits.maxItemChars })),
                  h('div', { className: 'dshmem-buttons' },
                    h('button', {
                      type: 'button', className: 'dshmem-btn', disabled: Boolean(busy),
                      'aria-label': t('cancelEdit'),
                      onClick: () => {
                        focusTargetRef.current = `edit:${memory.id}`;
                        setEditing(null);
                      },
                    }, t('cancel')),
                    h('button', {
                      type: 'button', className: 'dshmem-btn dshmem-btn-primary',
                      disabled: Boolean(busy) || editing.content.trim().length === 0,
                      'aria-label': t('saveEditAria', { text: short }),
                      onClick: saveEdit,
                    }, busy === `update:${memory.id}` ? t('saving') : t('save')),
                  ),
                ),
              )
              : h(React.Fragment, null,
                h('div', { className: 'dshmem-item-top' },
                  h('p', { className: 'dshmem-item-text' }, memory.content),
                  h('div', { className: 'dshmem-buttons', role: 'group', 'aria-label': t('memoryActionsLabel') },
                    isDeleting
                      ? h(React.Fragment, null,
                        h('button', {
                          type: 'button', className: 'dshmem-btn dshmem-btn-danger-solid',
                          'aria-label': t('confirmDeleteMemoryAria', { text: short }),
                          disabled: Boolean(busy), onClick: () => removeMemory(memory),
                        }, busy === `delete:${memory.id}` ? t('deleting') : t('confirmDelete')),
                        h('button', {
                          type: 'button', className: 'dshmem-btn', disabled: Boolean(busy),
                          autoFocus: true,
                          'aria-label': t('cancelDelete'),
                          onClick: () => {
                            focusTargetRef.current = `delete:${memory.id}`;
                            setPendingDelete(null);
                          },
                        }, t('cancel')),
                      )
                      : h(React.Fragment, null,
                        h('button', {
                          ref: actionRef(`edit:${memory.id}`),
                          type: 'button', className: 'dshmem-btn dshmem-btn-ghost',
                          'aria-label': t('editMemoryAria', { text: short }),
                          disabled: Boolean(busy), onClick: () => startEdit(memory),
                        }, t('edit')),
                        h('button', {
                          ref: actionRef(`delete:${memory.id}`),
                          type: 'button', className: 'dshmem-btn dshmem-btn-ghost dshmem-btn-danger',
                          'aria-label': t('deleteMemoryAria', { text: short }),
                          disabled: Boolean(busy), onClick: () => { setPendingDelete(memory.id); setEditing(null); },
                        }, t('delete')),
                      ),
                  ),
                ),
                h('p', { className: 'dshmem-item-meta' },
                  translateOrRaw(t, `source_${memory.source}`, memory.source),
                  ' · ',
                  edited
                    ? t('updatedAt', { date: dateLabel(memory.updatedAt) })
                    : t('addedAt', { date: dateLabel(memory.createdAt) }),
                ),
              ),
          );
        });

        return h('div', { className: 'dshmem-page' },
          h('style', null, CSS),
          h('div', { className: 'dshmem-header' },
            h('h2', { className: 'dshmem-title' }, t('title')),
            h('p', { className: 'dshmem-subtitle' }, t('subtitle')),
          ),
          loadError
            ? h('div', { className: 'dshmem-alert', role: 'alert' },
              h('div', { className: 'dshmem-alert-copy' },
                h('span', { className: 'dshmem-alert-title' }, t('loadError', { message: describeError(loadError) })),
              ),
              h('button', {
                type: 'button', className: 'dshmem-btn', disabled: Boolean(busy),
                onClick: () => void refresh(false),
              }, t('retry')),
            )
            : null,
          renderFeedback(),
          renderWarnings(),
          learning
            ? h('div', { className: 'dshmem-progress' },
              h('span', null, t('learning')),
              h('div', {
                className: 'dshmem-progress-track', role: 'progressbar', 'aria-label': t('learning'),
              }, h('span', { className: 'dshmem-progress-bar' })),
            )
            : null,
          h('section', { className: 'dshmem-card', 'aria-label': t('title') },
            h('div', { className: 'dshmem-row' },
              h('div', { className: 'dshmem-row-copy' },
                h('h3', { id: enabledTitleId, className: 'dshmem-label' }, t('enabledTitle')),
                h('p', { id: enabledDescId, className: 'dshmem-desc' }, t('enabledDesc')),
              ),
              switchButton({
                checked: Boolean(settings.enabled),
                labelId: enabledTitleId,
                descId: enabledDescId,
                disabled: false,
                onClick: () => toggle({ enabled: !settings.enabled }, 'toggle-enabled'),
              }),
            ),
            h('div', { className: 'dshmem-row' },
              h('div', { className: 'dshmem-row-copy' },
                h('h3', { id: autoTitleId, className: 'dshmem-label' }, t('autoTitle')),
                h('p', { id: autoDescId, className: 'dshmem-desc' }, settings.enabled ? t('autoDesc') : t('autoDisabledHint')),
              ),
              switchButton({
                checked: Boolean(settings.enabled && settings.autoExtract),
                labelId: autoTitleId,
                descId: autoDescId,
                disabled: !settings.enabled,
                onClick: () => toggle({ autoExtract: !settings.autoExtract }, 'toggle-auto'),
              }),
            ),
          ),
          meta.lastError
            ? h('div', { className: 'dshmem-alert', role: 'status' },
              h('div', { className: 'dshmem-alert-copy' },
                h('span', { className: 'dshmem-alert-title' }, t('lastErrorTitle')),
                h('span', { className: 'dshmem-alert-detail' }, meta.lastError),
                meta.lastExtractionAt
                  ? h('span', { className: 'dshmem-alert-detail' }, t('lastErrorMeta', { date: dateLabel(meta.lastExtractionAt, true) }))
                  : null,
              ),
              h('button', {
                type: 'button', className: 'dshmem-btn dshmem-btn-ghost',
                disabled: Boolean(busy),
                onClick: () => { void run('clear-error', 'clearError', {}); },
              }, t('dismiss')),
            )
            : null,
          h('section', { className: 'dshmem-card', 'aria-label': t('addTitle') },
            h('div', { className: 'dshmem-card-body' },
              h('h3', { className: 'dshmem-section-title' }, t('addTitle')),
              h('div', { className: 'dshmem-form' },
                h('textarea', {
                  ref: addInputRef,
                  className: 'dshmem-textarea',
                  value: draft,
                  maxLength: limits.maxItemChars,
                  rows: 2,
                  placeholder: t('addPlaceholder'),
                  'aria-label': t('addLabel'),
                  'aria-describedby': addDescribedBy,
                  disabled: busy === 'add' || !settings.enabled || addLimitReached,
                  onChange: (event) => setDraft(event.target.value),
                  onKeyDown: (event) => {
                    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
                      event.preventDefault();
                      submitAdd();
                    }
                  },
                }),
                h('div', { className: 'dshmem-form-foot' },
                  h('span', { id: addCountId, className: 'dshmem-charcount' }, t('chars', { count: draft.trim().length, max: limits.maxItemChars })),
                  h('button', {
                    type: 'button', className: 'dshmem-btn dshmem-btn-primary',
                    disabled: Boolean(busy) || !settings.enabled || addLimitReached || draft.trim().length === 0,
                    onClick: submitAdd,
                  }, busy === 'add' ? t('adding') : t('addButton')),
                ),
              ),
              !settings.enabled
                ? h('p', { id: addHintId, className: 'dshmem-notice', role: 'status' }, t('addDisabledHint'))
                : addLimitReached
                  ? h('p', { id: addHintId, className: 'dshmem-notice dshmem-notice-strong', role: 'status' }, t('limitReached'))
                  : null,
            ),
          ),
          h('section', { className: 'dshmem-card', 'aria-label': t('listTitle') },
            h('div', { className: 'dshmem-section-head' },
              h('div', { className: 'dshmem-card-body' },
                h('h3', { className: 'dshmem-section-title' }, t('listTitle')),
                h('p', { className: 'dshmem-section-hint' }, t('listHint')),
              ),
              h('span', { className: 'dshmem-count' }, t('count', { count: memories.length, max: limits.maxMemories })),
            ),
            memories.length === 0
              ? h('div', { className: 'dshmem-empty' },
                h('span', { className: 'dshmem-empty-icon' }, h(MemoryIcon, { size: 24 })),
                h('p', { className: 'dshmem-empty-title' }, t('emptyTitle')),
                h('p', { className: 'dshmem-empty-hint' }, settings.enabled ? t('emptyHint') : t('emptyHintOff')),
              )
              : h('ul', { className: 'dshmem-list' }, listItems),
            memories.length > 0
              ? (confirmClear
                ? h('div', { className: 'dshmem-clear-confirm' },
                  h('span', { className: 'dshmem-desc' }, t('clearConfirm')),
                  h('div', { className: 'dshmem-buttons' },
                    h('button', {
                      type: 'button', className: 'dshmem-btn', disabled: Boolean(busy),
                      onClick: () => setConfirmClear(false),
                    }, t('cancel')),
                    h('button', {
                      type: 'button', className: 'dshmem-btn dshmem-btn-danger-solid',
                      disabled: Boolean(busy), onClick: clearAll,
                    }, busy === 'clear' ? t('deleting') : t('clearConfirmButton')),
                  ),
                )
                : h('div', { className: 'dshmem-section-head' },
                  h('span', { className: 'dshmem-spacer' }),
                  h('button', {
                    type: 'button', className: 'dshmem-btn dshmem-btn-ghost dshmem-btn-danger',
                    disabled: Boolean(busy), onClick: () => { setConfirmClear(true); setEditing(null); setPendingDelete(null); },
                  }, t('deleteAll')),
                ))
              : null,
          ),
          h('p', { className: 'dshmem-footer' }, t('footer')),
        );
      };
    }

    return {
      inject: ['slots', 'connection', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, DICTIONARIES), 'dsh-memory.locale');
        const MemoryPage = createMemoryPage(ctx);
        ctx.effect(() => ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: 'memory',
          order: 8,
          label: () => ctx.locale.bind(NS)('sectionTitle'),
        }, MemoryPage)), 'dsh-memory.settings-section');
        ctx.effect(() => ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
          name: 'settings.section.icon',
          id: 'memory',
        }, MemoryIcon)), 'dsh-memory.settings-section-icon');
      },
    };
  },
});
