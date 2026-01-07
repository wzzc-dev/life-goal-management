<!--
任务管理面板组件
主面板，包含任务树和管理功能
-->
<script lang="ts">
    import { onMount, onDestroy } from 'svelte';
    import TaskTree from './TaskTree.svelte';
    import { lsNotebooks, getIDsByHPath } from '@/api';
    import type { NotebookId, App } from '@/types';

    export let app: App;

    let currentNotebookId: NotebookId | undefined;
    let notebooks: any[] = [];
    let activeTab: 'tasks' | 'stats' | 'settings' = 'tasks';
    let panelWidth = 1200;
    let isResizing = false;

    // 路径选择相关
    let selectedPath = '/目标';
    let pathInput = "/目标";
    let showPathSelector = false;
    let folders: string[] = [];
    let pathError: string | null = null;
    let isValidPath = true;

    onMount(async () => {
        await loadNotebooks();
        loadPanelWidth();
        await loadAvailablePaths();
    });

    // 监听笔记本变化
    $: if (currentNotebookId) {
        loadAvailablePaths();
        selectedPath = '/目标';
        pathInput = '/目标';
        pathError = null;
        isValidPath = true;
    }

    onMount(async () => {
        await loadNotebooks();
        loadPanelWidth();
    });

    onDestroy(() => {
        savePanelWidth();
    });

    async function loadNotebooks() {
        try {
            const response = await lsNotebooks();
            notebooks = response.notebooks.filter((nb: any) => !nb.closed);

            // 优先选择包含"目标"或"任务"字样的笔记本
            const preferredNotebook = notebooks.find((nb: any) =>
                nb.name.includes('目标') || nb.name.includes('任务') || nb.name.includes('Goal')
            );

            currentNotebookId = preferredNotebook?.id || notebooks[0]?.id;
        } catch (error) {
            console.error('Error loading notebooks:', error);
        }
    }

    async function loadAvailablePaths() {
        if (!currentNotebookId) return;

        try {
            // 获取所有可能的路径（这里简化处理，实际可以从文件树获取）
            folders = ['/目标', '/个人', '/工作', '/学习',  '/任务'];
        } catch (error) {
            console.error('Error loading paths:', error);
        }
    }

    async function validatePath() {
        if (!currentNotebookId) {
            pathError = '请先选择笔记本';
            isValidPath = false;
            return false;
        }

        // 标准化路径
        let normalizedPath = pathInput.trim();
        if (!normalizedPath.startsWith('/')) {
            normalizedPath = '/' + normalizedPath;
        }

        // 基本验证
        if (normalizedPath.includes('..')) {
            pathError = '路径不能包含 ..';
            isValidPath = false;
            return false;
        }

        try {
            // 验证路径是否存在（使用思源 API）
            await getIDsByHPath(currentNotebookId, normalizedPath);
            isValidPath = true;
            pathError = null;
            selectedPath = normalizedPath;
            return true;
        } catch (error) {
            pathError = '路径不存在或无法访问';
            isValidPath = false;
            return false;
        }
    }

    function applyPath() {
        if (validatePath()) {
            showPathSelector = false;
        }
    }

    function selectFolder(folder: string) {
        pathInput = folder;
        validatePath();
    }

    function loadPanelWidth() {
        const saved = localStorage.getItem('task-panel-width');
        if (saved) {
            panelWidth = parseInt(saved, 10);
        }
    }

    function savePanelWidth() {
        localStorage.setItem('task-panel-width', panelWidth.toString());
    }

    function handleNotebookChange(event: Event) {
        const select = event.target as HTMLSelectElement;
        currentNotebookId = select.value;
    }

    function startResize() {
        isResizing = true;
        document.addEventListener('mousemove', handleResize);
        document.addEventListener('mouseup', stopResize);
    }

    function handleResize(e: MouseEvent) {
        if (!isResizing) return;
        panelWidth = e.clientX;
    }

    function stopResize() {
        isResizing = false;
        document.removeEventListener('mousemove', handleResize);
        document.removeEventListener('mouseup', stopResize);
        savePanelWidth();
    }

    function exportTasks() {
        // 导出功能待实现
        console.log('Export tasks');
    }

    function importTasks() {
        // 导入功能待实现
        console.log('Import tasks');
    }

    function handleDialogKeydown(event: KeyboardEvent) {
        if (event.key === 'Escape') {
            showPathSelector = false;
        }
    }
</script>

<div class="task-panel" style="width: {panelWidth}px">
    <!-- 面板头部 -->
    <div class="task-panel__header">
        <div class="header__left">
            <h2 class="header__title">🎯 目标管理</h2>
            
            {#if notebooks.length > 1}
                <div class="header__notebook">
                    <select class="b3-select" bind:value={currentNotebookId} on:change={handleNotebookChange}>
                        {#each notebooks as notebook}
                            <option value={notebook.id}>{notebook.name}</option>
                        {/each}
                    </select>
                </div>
            {/if}

            <!-- 路径选择器 -->
            <div class="header__path">
                <button
                    class="b3-button b3-button--text path-selector__button"
                    on:click={() => showPathSelector = !showPathSelector}
                    title="选择目标文件夹"
                >
                    📁 {selectedPath}
                </button>
            </div>
        </div>

        <div class="header__right">
            <button class="b3-button b3-button--text" on:click={exportTasks} title="导出任务">
                📤 导出
            </button>
            <button class="b3-button b3-button--text" on:click={importTasks} title="导入任务">
                📥 导入
            </button>
        </div>
    </div>

    <!-- 路径选择器弹窗 -->
    {#if showPathSelector}
        <div class="path-selector-overlay" on:click={(e) => { if (e.target === e.currentTarget) showPathSelector = false; }} role="presentation">
            <!-- svelte-ignore a11y-no-noninteractive-element-interactions -->
            <div class="path-selector" on:keydown={handleDialogKeydown} tabindex="-1" role="dialog" aria-modal="true" aria-labelledby="path-selector-title">
                <div class="path-selector__header">
                    <h3 id="path-selector-title">📂 选择目标文件夹</h3>
                    <button
                        class="b3-button b3-button--text"
                        on:click={() => showPathSelector = false}
                        aria-label="关闭"
                    >
                        ✕
                    </button>
                </div>

                <div class="path-selector__body">
                    <div class="path-input-group">
                        <span class="path-label">输入路径</span>
                        <div class="path-input-wrapper">
                            <input
                                type="text"
                                class="b3-text-field path-input"
                                bind:value={pathInput}
                                placeholder="/路径/到/文件夹"
                                on:input={() => pathError = null}
                                aria-label="输入文件夹路径"
                            />
                            <button
                                class="b3-button path-input__validate"
                                on:click={validatePath}
                                title="验证路径"
                            >
                                ✓
                            </button>
                        </div>
                        {#if pathError}
                            <div class="path-error">
                                ❌ {pathError}
                            </div>
                        {:else if isValidPath && pathInput}
                            <div class="path-success">
                                ✓ 路径有效
                            </div>
                        {/if}
                    </div>

                    <div class="path-suggestions">
                        <span class="path-label">快速选择</span>
                        <div class="folder-list" role="listbox" aria-label="文件夹列表">
                            {#each folders as folder}
                                <button
                                    class="folder-item"
                                    class:folder-item--active={selectedPath === folder}
                                    on:click={() => selectFolder(folder)}
                                    on:keydown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                            e.preventDefault();
                                            selectFolder(folder);
                                        }
                                    }}
                                    role="option"
                                    aria-selected={selectedPath === folder}
                                >
                                    📁 {folder === '/' ? '根目录' : folder}
                                </button>
                            {/each}
                        </div>
                    </div>
                </div>

                <div class="path-selector__footer">
                    <div class="path-info">
                        <span class="info-item">
                            📋 当前: <strong>{selectedPath}</strong>
                        </span>
                        <span class="info-item">
                            📁 状态: {isValidPath ? '✓ 有效' : '✗ 无效'}
                        </span>
                    </div>
                    <div class="path-actions">
                        <button
                            class="b3-button"
                            on:click={() => {
                                pathInput = '/';
                                validatePath();
                            }}
                        >
                            重置为根目录
                        </button>
                        <button
                            class="b3-button b3-button--primary"
                            on:click={applyPath}
                            disabled={!isValidPath}
                        >
                            应用路径
                        </button>
                    </div>
                </div>
            </div>
        </div>
    {/if}

    <!-- 标签页导航 -->
    <div class="task-panel__tabs">
        <button 
            class="tab-button {activeTab === 'tasks' ? 'tab-button--active' : ''}"
            on:click={() => activeTab = 'tasks'}
        >
            📋 任务列表
        </button>
        <button 
            class="tab-button {activeTab === 'stats' ? 'tab-button--active' : ''}"
            on:click={() => activeTab = 'stats'}
        >
            📊 统计分析
        </button>
        <button 
            class="tab-button {activeTab === 'settings' ? 'tab-button--active' : ''}"
            on:click={() => activeTab = 'settings'}
        >
            ⚙️ 设置
        </button>
    </div>

    <!-- 标签页内容 -->
    <div class="task-panel__content">
        {#if activeTab === 'tasks'}
            <div class="panel-content panel-content--tasks">
                <TaskTree notebookId={currentNotebookId} {app} selectedPath={selectedPath} />
            </div>
        {:else if activeTab === 'stats'}
            <div class="panel-content panel-content--stats">
                <div class="stats-panel">
                    <h3>📊 统计分析</h3>
                    <p>功能开发中...</p>
                    <div class="stats-placeholder">
                        <div class="placeholder-item">
                            <div class="placeholder-icon">📈</div>
                            <div class="placeholder-text">进度趋势图表</div>
                        </div>
                        <div class="placeholder-item">
                            <div class="placeholder-icon">🎯</div>
                            <div class="placeholder-text">目标达成率统计</div>
                        </div>
                        <div class="placeholder-item">
                            <div class="placeholder-icon">⏱️</div>
                            <div class="placeholder-text">时间分析报告</div>
                        </div>
                        <div class="placeholder-item">
                            <div class="placeholder-icon">📊</div>
                            <div class="placeholder-text">优先级分布图</div>
                        </div>
                    </div>
                </div>
            </div>
        {:else if activeTab === 'settings'}
            <div class="panel-content panel-content--settings">
                <div class="settings-panel">
                    <h3>⚙️ 设置</h3>
                    <div class="settings-section">
                        <h4>显示设置</h4>
                        <label class="setting-item">
                            <span class="setting-label">默认视图</span>
                            <select class="b3-select">
                                <option>树形视图</option>
                                <option>列表视图</option>
                                <option>看板视图</option>
                            </select>
                        </label>
                        <label class="setting-item">
                            <span class="setting-label">默认排序</span>
                            <select class="b3-select">
                                <option>创建时间</option>
                                <option>优先级</option>
                                <option>截止日期</option>
                            </select>
                        </label>
                    </div>

                    <div class="settings-section">
                        <h4>通知设置</h4>
                        <label class="setting-item">
                            <input type="checkbox" checked />
                            <span class="setting-label">任务到期提醒</span>
                        </label>
                        <label class="setting-item">
                            <input type="checkbox" checked />
                            <span class="setting-label">任务完成通知</span>
                        </label>
                        <label class="setting-item">
                            <span class="setting-label">提醒时间</span>
                            <select class="b3-select">
                                <option>提前1天</option>
                                <option>提前3天</option>
                                <option>提前7天</option>
                            </select>
                        </label>
                    </div>

                    <div class="settings-section">
                        <h4>数据管理</h4>
                        <div class="setting-actions">
                            <button class="b3-button">🔄 同步数据</button>
                            <button class="b3-button">🗑️ 清空缓存</button>
                        </div>
                    </div>
                </div>
            </div>
        {/if}
    </div>

    <!-- 调整大小手柄 -->
    <!-- svelte-ignore a11y-no-noninteractive-element-interactions -->
    <div class="task-panel__resizer" on:mousedown={startResize} role="separator" aria-orientation="vertical" aria-label="调整面板大小" tabindex="-1"></div>
</div>

<style>
    .task-panel {
        display: flex;
        flex-direction: column;
        height: 100vh;
        background: var(--b3-theme-background);
        border-right: 1px solid var(--b3-border-color);
        position: relative;
        min-width: 800px;
        max-width: 100%;
    }

    .task-panel__header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        padding: 16px 20px;
        background: var(--b3-theme-surface);
        border-bottom: 1px solid var(--b3-border-color);
        gap: 12px;
    }

    .header__left {
        display: flex;
        align-items: center;
        gap: 12px;
        flex: 1;
        min-width: 0;
    }

    .header__title {
        font-size: 18px;
        font-weight: 600;
        color: var(--b3-theme-text);
        margin: 0;
        white-space: nowrap;
    }

    .header__notebook {
        flex: 1;
        min-width: 120px;
    }

    .header__notebook select {
        width: 100%;
        max-width: 300px;
    }

    .header__path {
        flex: 1;
        min-width: 150px;
    }

    .path-selector__button {
        width: 100%;
        justify-content: flex-start;
        gap: 8px;
        font-size: 14px;
        padding: 8px 12px;
        border: 1px solid var(--b3-border-color);
        background: var(--b3-theme-surface);
        transition: all 0.2s ease;
    }

    .path-selector__button:hover {
        background: var(--b3-theme-hover);
        border-color: var(--b3-theme-primary);
    }

    .header__right {
        display: flex;
        gap: 8px;
    }

    /* 路径选择器弹窗 */
    .path-selector-overlay {
        position: fixed;
        top: 0;
        left: 0;
        right: 0;
        bottom: 0;
        background: rgba(0, 0, 0, 0.5);
        display: flex;
        align-items: center;
        justify-content: center;
        z-index: 1000;
    }

    .path-selector {
        background: var(--b3-theme-background);
        border-radius: 8px;
        box-shadow: 0 4px 20px rgba(0, 0, 0, 0.2);
        width: 500px;
        max-width: 90vw;
        max-height: 80vh;
        display: flex;
        flex-direction: column;
        overflow: hidden;
    }

    .path-selector__header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        padding: 16px 20px;
        border-bottom: 1px solid var(--b3-border-color);
        background: var(--b3-theme-surface);
    }

    .path-selector__header h3 {
        margin: 0;
        font-size: 16px;
        font-weight: 600;
        color: var(--b3-theme-text);
    }

    .path-selector__body {
        padding: 20px;
        overflow-y: auto;
        flex: 1;
    }

    .path-input-group {
        margin-bottom: 24px;
    }

    .path-label {
        display: block;
        font-size: 14px;
        font-weight: 500;
        color: var(--b3-theme-text);
        margin-bottom: 8px;
    }

    .path-input-wrapper {
        display: flex;
        gap: 8px;
    }

    .path-input {
        flex: 1;
        padding: 10px 12px;
        border: 1px solid var(--b3-border-color);
        border-radius: 4px;
        background: var(--b3-theme-surface);
        color: var(--b3-theme-text);
        font-size: 14px;
        font-family: monospace;
        transition: border-color 0.2s ease;
    }

    .path-input:focus {
        outline: none;
        border-color: var(--b3-theme-primary);
    }

    .path-input__validate {
        padding: 10px 16px;
        background: var(--b3-theme-primary);
        color: white;
        border: none;
        border-radius: 4px;
        cursor: pointer;
        transition: background 0.2s ease;
    }

    .path-input__validate:hover {
        background: var(--b3-theme-primary-light);
    }

    .path-error {
        margin-top: 8px;
        padding: 8px 12px;
        background: var(--b3-theme-danger-light);
        border-left: 3px solid var(--b3-theme-danger);
        border-radius: 4px;
        font-size: 13px;
        color: var(--b3-theme-danger);
    }

    .path-success {
        margin-top: 8px;
        padding: 8px 12px;
        background: var(--b3-theme-success-light);
        border-left: 3px solid var(--b3-theme-success);
        border-radius: 4px;
        font-size: 13px;
        color: var(--b3-theme-success);
    }

    .path-suggestions {
        margin-top: 24px;
    }

    .folder-list {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
        gap: 8px;
        margin-top: 12px;
    }

    .folder-item {
        padding: 12px 16px;
        background: var(--b3-theme-surface);
        border: 1px solid var(--b3-border-color);
        border-radius: 6px;
        text-align: left;
        cursor: pointer;
        transition: all 0.2s ease;
        font-size: 14px;
    }

    .folder-item:hover {
        background: var(--b3-theme-hover);
        border-color: var(--b3-theme-primary);
        transform: translateY(-2px);
    }

    .folder-item--active {
        background: var(--b3-theme-primary-light);
        border-color: var(--b3-theme-primary);
    }

    .path-selector__footer {
        padding: 16px 20px;
        border-top: 1px solid var(--b3-border-color);
        background: var(--b3-theme-surface);
    }

    .path-info {
        display: flex;
        justify-content: space-between;
        align-items: center;
        margin-bottom: 16px;
        padding: 12px;
        background: var(--b3-theme-background);
        border-radius: 4px;
        border: 1px solid var(--b3-border-color);
    }

    .info-item {
        font-size: 13px;
        color: var(--b3-theme-text-secondary);
    }

    .info-item strong {
        color: var(--b3-theme-text);
        font-weight: 500;
    }

    .path-actions {
        display: flex;
        justify-content: flex-end;
        gap: 12px;
    }

    .path-actions button:disabled {
        opacity: 0.5;
        cursor: not-allowed;
    }

    .task-panel__tabs {
        display: flex;
        background: var(--b3-theme-surface);
        border-bottom: 1px solid var(--b3-border-color);
    }

    .tab-button {
        flex: 1;
        padding: 12px 16px;
        background: transparent;
        border: none;
        color: var(--b3-theme-text-secondary);
        cursor: pointer;
        font-size: 14px;
        transition: all 0.2s ease;
        border-bottom: 2px solid transparent;
    }

    .tab-button:hover {
        background: var(--b3-theme-hover);
        color: var(--b3-theme-text);
    }

    .tab-button--active {
        color: var(--b3-theme-primary);
        border-bottom-color: var(--b3-theme-primary);
        background: var(--b3-theme-hover);
    }

    .task-panel__content {
        flex: 1;
        overflow: hidden;
        display: flex;
        flex-direction: column;
    }

    .panel-content {
        flex: 1;
        overflow-y: auto;
        padding: 20px;
    }

    .stats-panel,
    .settings-panel {
        max-width: 800px;
        margin: 0 auto;
    }

    .stats-panel h3,
    .settings-panel h3 {
        margin-bottom: 20px;
        color: var(--b3-theme-text);
    }

    .stats-placeholder {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
        gap: 16px;
        margin-top: 20px;
    }

    .placeholder-item {
        display: flex;
        flex-direction: column;
        align-items: center;
        padding: 24px;
        background: var(--b3-theme-surface);
        border-radius: 8px;
        gap: 12px;
        text-align: center;
    }

    .placeholder-icon {
        font-size: 48px;
        opacity: 0.5;
    }

    .placeholder-text {
        color: var(--b3-theme-text-secondary);
        font-size: 14px;
    }

    .settings-section {
        margin-bottom: 24px;
        padding: 16px;
        background: var(--b3-theme-surface);
        border-radius: 8px;
    }

    .settings-section h4 {
        margin: 0 0 16px 0;
        color: var(--b3-theme-text);
        font-size: 14px;
        font-weight: 600;
    }

    .setting-item {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 12px 0;
        border-bottom: 1px solid var(--b3-border-color);
    }

    .setting-item:last-child {
        border-bottom: none;
    }

    .setting-label {
        color: var(--b3-theme-text);
        font-size: 14px;
    }

    .setting-item select {
        min-width: 150px;
    }

    .setting-actions {
        display: flex;
        gap: 12px;
        flex-wrap: wrap;
    }

    .task-panel__resizer {
        position: absolute;
        right: 0;
        top: 0;
        bottom: 0;
        width: 4px;
        cursor: ew-resize;
        background: var(--b3-border-color);
        transition: background 0.2s ease;
    }

    .task-panel__resizer:hover {
        background: var(--b3-theme-primary);
    }

    @media (max-width: 768px) {
        .task-panel {
            min-width: 100%;
        }

        .task-panel__header {
            flex-direction: column;
            align-items: stretch;
        }

        .header__notebook select {
            max-width: 100%;
        }

        .path-selector {
            width: 95vw;
            max-height: 85vh;
        }

        .folder-list {
            grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
        }

        .stats-placeholder {
            grid-template-columns: 1fr;
        }

        .setting-item {
            flex-direction: column;
            align-items: flex-start;
            gap: 8px;
        }

        .setting-item select {
            width: 100%;
        }

        .path-selector__footer {
            flex-direction: column;
        }

        .path-info {
            flex-direction: column;
            align-items: flex-start;
            gap: 8px;
        }

        .path-actions {
            width: 100%;
        }

        .path-actions button {
            flex: 1;
        }
    }
</style>
