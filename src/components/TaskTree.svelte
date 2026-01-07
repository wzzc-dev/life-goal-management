<!--
任务树组件
显示所有任务的树形结构，支持过滤和排序
-->
<script lang="ts">
    import { onMount } from 'svelte';
    import type { Task, TaskFilter, TaskSort, TaskStats, App } from '@/types';
    import { TaskPriority, TaskStatus } from '@/types';
    import { getTasks, getTaskStats, deleteTask, createTask } from '@/services/taskService';
    import TaskItem from './TaskItem.svelte';
    import { inputDialogSync } from '@/libs/dialog';

    export let notebookId: string | undefined;
    export let app: App;
    export let selectedPath: string = '/';

    let tasks: Task[] = [];
    let filteredTasks: Task[] = [];
    let stats: TaskStats | null = null;
    let loading = false;
    let error: string | null = null;

    // 过滤器和排序状态
    let filter: TaskFilter = {};
    let sort: TaskSort = { field: 'createdAt', order: 'desc' };

    // 搜索和过滤UI状态
    let searchQuery = '';
    let statusFilter: TaskStatus | 'all' = 'all';
    let priorityFilter: TaskPriority | 'all' = 'all';
    let categoryFilter: string = 'all';
    let sortField: string = 'createdAt';
    let sortOrder: 'asc' | 'desc' = 'desc';
    let showCompleted = true;
    let showCancelled = true;

    // 可用的类别
    let categories: string[] = [];

    onMount(async () => {
        await loadTasks();
    });

    // 监听路径变化
    $: if (selectedPath) {
        loadTasks();
    }

    async function loadTasks() {
        loading = true;
        error = null;
        try {
            tasks = await getTasks(notebookId, { ...filter, path: selectedPath });
            stats = await getTaskStats(notebookId, { ...filter, path: selectedPath });

            // 提取所有类别
            const categorySet = new Set<string>();
            tasks.forEach(task => {
                if (task.category) {
                    categorySet.add(task.category);
                }
            });
            categories = Array.from(categorySet);

            applyFilterAndSort();
        } catch (err) {
            error = err instanceof Error ? err.message : '加载任务失败';
            console.error('Error loading tasks:', err);
        } finally {
            loading = false;
        }
    }

    function applyFilterAndSort() {
        filteredTasks = [...tasks];

        // 应用搜索
        if (searchQuery.trim()) {
            const query = searchQuery.toLowerCase();
            filteredTasks = filteredTasks.filter(task =>
                task.title.toLowerCase().includes(query) ||
                task.description.toLowerCase().includes(query) ||
                (task.tags && task.tags.some(tag => tag.toLowerCase().includes(query)))
            );
        }

        // 应用状态过滤
        if (statusFilter !== 'all') {
            filteredTasks = filteredTasks.filter(task => {
                // 递归检查所有子任务
                if (task.status === statusFilter) return true;
                if (task.children && task.children.length > 0) {
                    return task.children.some(child => child.status === statusFilter);
                }
                return false;
            });
        }

        // 应用优先级过滤
        if (priorityFilter !== 'all') {
            filteredTasks = filteredTasks.filter(task => task.priority === priorityFilter);
        }

        // 应用类别过滤
        if (categoryFilter !== 'all') {
            filteredTasks = filteredTasks.filter(task => task.category === categoryFilter);
        }

        // 应用显示选项
        if (!showCompleted) {
            filteredTasks = filterOutStatus(filteredTasks, TaskStatus.COMPLETED);
        }
        if (!showCancelled) {
            filteredTasks = filterOutStatus(filteredTasks, TaskStatus.CANCELLED);
        }

        // 只显示根任务
        filteredTasks = filteredTasks.filter(task => !task.parentId);

        // 应用排序
        filteredTasks.sort((a, b) => {
            let comparison = 0;
            switch (sortField) {
                case 'title':
                    comparison = a.title.localeCompare(b.title);
                    break;
                case 'priority':
                    comparison = b.priority - a.priority;
                    break;
                case 'deadline':
                    if (!a.deadline) comparison = 1;
                    else if (!b.deadline) comparison = -1;
                    else comparison = new Date(a.deadline).getTime() - new Date(b.deadline).getTime();
                    break;
                case 'createdAt':
                    comparison = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
                    break;
                case 'updatedAt':
                    comparison = new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
                    break;
                case 'progress':
                    comparison = b.progress - a.progress;
                    break;
            }
            return sortOrder === 'asc' ? comparison : -comparison;
        });

        sort = { field: sortField as any, order: sortOrder };
    }

    function filterOutStatus(tasks: Task[], status: TaskStatus): Task[] {
        return tasks.filter(task => {
            if (task.status === status) return false;
            if (task.children && task.children.length > 0) {
                task.children = filterOutStatus(task.children, status);
            }
            return true;
        });
    }

    function handleTaskUpdate(event: any) {
        const updatedTask = event.detail;
        // 更新任务列表中的任务
        updateTaskInList(tasks, updatedTask);
        applyFilterAndSort();

        // 重新加载统计
        getTaskStats(notebookId, { ...filter, path: selectedPath }).then(newStats => {
            stats = newStats;
        });
    }

    function updateTaskInList(taskList: Task[], updatedTask: Task): boolean {
        for (let i = 0; i < taskList.length; i++) {
            if (taskList[i].id === updatedTask.id) {
                taskList[i] = updatedTask;
                return true;
            }
            if (taskList[i].children && taskList[i].children.length > 0) {
                if (updateTaskInList(taskList[i].children, updatedTask)) {
                    return true;
                }
            }
        }
        return false;
    }

    async function handleTaskDelete(event: any) {
        const taskId = event.detail;
        try {
            await deleteTask(taskId);
            await loadTasks();
        } catch (err) {
            error = err instanceof Error ? err.message : '删除任务失败';
            console.error('Error deleting task:', err);
        }
    }

    async function handleAddChild(event: any) {
        const parentId = event.detail;
        console.log('[handleAddChild] 开始添加子任务', { parentId });

        const title = await inputDialogSync({
            title: '添加子任务',
            placeholder: '请输入子任务标题',
            width: '520px',
            height: '200px'
        });

        console.log('[handleAddChild] 用户输入:', title);

        if (title && title.trim()) {
            try {
                await createTask(notebookId || '', selectedPath, {
                    parentId,
                    title: title.trim()
                });
                await loadTasks();
            } catch (err) {
                error = err instanceof Error ? err.message : '创建子任务失败';
                console.error('[handleAddChild] Error creating child task:', err);
            }
        } else {
            console.log('[handleAddChild] 用户取消或输入为空');
        }
    }

    function handleSearch() {
        applyFilterAndSort();
    }

    function handleSortChange(field: string) {
        sortField = field;
        applyFilterAndSort();
    }

    function toggleSortOrder() {
        sortOrder = sortOrder === 'asc' ? 'desc' : 'asc';
        applyFilterAndSort();
    }

    async function createNewRootTask() {
        console.log('[createNewRootTask] 开始创建根任务', { notebookId, selectedPath });

        const title = await inputDialogSync({
            title: '新建任务',
            placeholder: '请输入任务标题',
            width: '520px',
            height: '200px'
        });

        console.log('[createNewRootTask] 用户输入的标题:', title);

        if (title && title.trim()) {
            try {
                console.log('[createNewRootTask] 调用 createTask');
                await createTask(notebookId || '', selectedPath, {
                    title: title.trim()
                });
                console.log('[createNewRootTask] 任务创建完成,开始加载任务列表');
                await loadTasks();
                console.log('[createNewRootTask] 任务列表加载完成');
            } catch (err) {
                error = err instanceof Error ? err.message : '创建任务失败';
                console.error('[createNewRootTask] Error creating task:', err);
            }
        } else {
            console.log('[createNewRootTask] 用户取消或输入为空');
        }
    }

    function expandAll() {
        // 递归展开所有任务
        expandAllTasks(filteredTasks);
    }

    function expandAllTasks(taskList: Task[]) {
        taskList.forEach(task => {
            // 这里需要通过某种方式设置expanded状态
            // 由于TaskItem组件的expanded是内部状态，我们需要使用store或其他方式
            if (task.children && task.children.length > 0) {
                expandAllTasks(task.children);
            }
        });
    }

    function collapseAll() {
        // 类似expandAll，但设置collapsed状态
    }
</script>

<div class="task-tree">
    <!-- 当前路径显示 -->
    {#if selectedPath && selectedPath !== '/'}
        <div class="task-tree__current-path">
            <span class="path-label">📂 当前路径:</span>
            <span class="path-value">{selectedPath}</span>
            <button
                class="b3-button b3-button--text path-clear-btn"
                on:click={() => {
                    selectedPath = '/';
                }}
                title="清除路径过滤"
            >
                🗑️
            </button>
        </div>
    {/if}

    <!-- 统计信息 -->
    {#if stats}
        <div class="task-tree__stats">
            <div class="stat-item">
                <span class="stat-label">总任务数</span>
                <span class="stat-value">{stats.total}</span>
            </div>
            <div class="stat-item stat-item--success">
                <span class="stat-label">已完成</span>
                <span class="stat-value">{stats.completed}</span>
            </div>
            <div class="stat-item stat-item--warning">
                <span class="stat-label">进行中</span>
                <span class="stat-value">{stats.inProgress}</span>
            </div>
            <div class="stat-item stat-item--info">
                <span class="stat-label">未开始</span>
                <span class="stat-value">{stats.notStarted}</span>
            </div>
            <div class="stat-item stat-item--danger">
                <span class="stat-label">已取消</span>
                <span class="stat-value">{stats.cancelled}</span>
            </div>
            <div class="stat-item">
                <span class="stat-label">总进度</span>
                <span class="stat-value">{stats.overallProgress}%</span>
            </div>
        </div>
    {/if}

    <!-- 搜索和过滤栏 -->
    <div class="task-tree__toolbar">
        <div class="toolbar__search">
            <input 
                type="text" 
                placeholder="搜索任务..." 
                class="b3-text-field fn__block"
                bind:value={searchQuery}
                on:input={handleSearch}
            />
        </div>

        <div class="toolbar__filters">
            <select class="b3-select fn__block" bind:value={statusFilter} on:change={handleSearch}>
                <option value="all">所有状态</option>
                <option value={TaskStatus.NOT_STARTED}>未开始</option>
                <option value={TaskStatus.IN_PROGRESS}>进行中</option>
                <option value={TaskStatus.COMPLETED}>已完成</option>
                <option value={TaskStatus.CANCELLED}>已取消</option>
            </select>

            <select class="b3-select fn__block" bind:value={priorityFilter} on:change={handleSearch}>
                <option value="all">所有优先级</option>
                <option value={TaskPriority.LOW}>低</option>
                <option value={TaskPriority.MEDIUM}>中</option>
                <option value={TaskPriority.HIGH}>高</option>
                <option value={TaskPriority.URGENT}>紧急</option>
            </select>

            {#if categories.length > 0}
                <select class="b3-select fn__block" bind:value={categoryFilter} on:change={handleSearch}>
                    <option value="all">所有类别</option>
                    {#each categories as category}
                        <option value={category}>{category}</option>
                    {/each}
                </select>
            {/if}
        </div>

        <div class="toolbar__sort">
            <select class="b3-select fn__block" bind:value={sortField} on:change={() => handleSortChange(sortField)}>
                <option value="createdAt">创建时间</option>
                <option value="updatedAt">更新时间</option>
                <option value="title">标题</option>
                <option value="priority">优先级</option>
                <option value="deadline">截止日期</option>
                <option value="progress">进度</option>
            </select>

            <button class="b3-button b3-button--text" on:click={toggleSortOrder}>
                {sortOrder === 'asc' ? '↑ 升序' : '↓ 降序'}
            </button>
        </div>

        <div class="toolbar__options">
            <label class="b3-checkbox">
                <input type="checkbox" bind:checked={showCompleted} on:change={handleSearch} />
                <span class="b3-checkbox__text">显示已完成</span>
            </label>

            <label class="b3-checkbox">
                <input type="checkbox" bind:checked={showCancelled} on:change={handleSearch} />
                <span class="b3-checkbox__text">显示已取消</span>
            </label>
        </div>

        <div class="toolbar__actions">
            <button class="b3-button" on:click={expandAll}>
                📂 展开全部
            </button>
            <button class="b3-button" on:click={collapseAll}>
                📁 折叠全部
            </button>
            <button class="b3-button b3-button--primary" on:click={createNewRootTask}>
                ➕ 新建任务
            </button>
            <button class="b3-button" on:click={loadTasks}>
                🔄 刷新
            </button>
        </div>
    </div>

    <!-- 加载状态 -->
    {#if loading}
        <div class="task-tree__loading">
            加载中...
        </div>
    {:else if error}
        <div class="task-tree__error">
            ❌ {error}
        </div>
    {:else if filteredTasks.length === 0}
        <div class="task-tree__empty">
            <div class="empty-icon">📋</div>
            <div class="empty-text">暂无任务</div>
            <button class="b3-button b3-button--primary" on:click={createNewRootTask}>
                创建第一个任务
            </button>
        </div>
    {:else}
        <!-- 任务列表 -->
        <div class="task-tree__list">
            {#each filteredTasks as task (task.id)}
                <TaskItem
                    task={task}
                    {app}
                    on:taskUpdate={handleTaskUpdate}
                    on:taskDelete={handleTaskDelete}
                    on:childAdd={handleAddChild}
                />
            {/each}
        </div>
    {/if}
</div>

<style>
    .task-tree {
        display: flex;
        flex-direction: column;
        height: 100%;
        gap: 16px;
    }

    .task-tree__current-path {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 12px 16px;
        background: var(--b3-theme-primary-light);
        border-radius: 8px;
        flex-wrap: wrap;
    }

    .path-label {
        font-size: 14px;
        font-weight: 500;
        color: var(--b3-theme-text-secondary);
    }

    .path-value {
        font-family: monospace;
        font-size: 14px;
        font-weight: 600;
        color: var(--b3-theme-primary);
        padding: 4px 12px;
        background: var(--b3-theme-background);
        border-radius: 4px;
    }

    .path-clear-btn {
        padding: 4px 12px;
        font-size: 12px;
        margin-left: auto;
    }

    .path-clear-btn:hover {
        background: var(--b3-theme-danger-light);
        color: var(--b3-theme-danger);
    }

    .task-tree__stats {
        display: flex;
        gap: 12px;
        padding: 12px;
        background: var(--b3-theme-surface);
        border-radius: 8px;
        flex-wrap: wrap;
    }

    .stat-item {
        display: flex;
        flex-direction: column;
        align-items: center;
        padding: 8px 16px;
        background: var(--b3-theme-background);
        border-radius: 6px;
        min-width: 80px;
    }

    .stat-item--success {
        border-left: 3px solid var(--b3-theme-success);
    }

    .stat-item--warning {
        border-left: 3px solid var(--b3-theme-warning);
    }

    .stat-item--info {
        border-left: 3px solid var(--b3-theme-info);
    }

    .stat-item--danger {
        border-left: 3px solid var(--b3-theme-danger);
    }

    .stat-label {
        font-size: 12px;
        color: var(--b3-theme-text-secondary);
        margin-bottom: 4px;
    }

    .stat-value {
        font-size: 20px;
        font-weight: 600;
        color: var(--b3-theme-text);
    }

    .task-tree__toolbar {
        display: flex;
        flex-direction: column;
        gap: 12px;
        padding: 16px;
        background: var(--b3-theme-surface);
        border-radius: 8px;
    }

    .toolbar__search {
        display: flex;
        gap: 8px;
    }

    .toolbar__filters {
        display: flex;
        gap: 8px;
        flex-wrap: wrap;
    }

    .toolbar__filters select,
    .toolbar__sort select {
        flex: 1;
        min-width: 120px;
    }

    .toolbar__sort {
        display: flex;
        gap: 8px;
    }

    .toolbar__options {
        display: flex;
        gap: 16px;
        flex-wrap: wrap;
        align-items: center;
    }

    .toolbar__actions {
        display: flex;
        gap: 8px;
        flex-wrap: wrap;
    }

    .task-tree__loading,
    .task-tree__error {
        padding: 40px;
        text-align: center;
        color: var(--b3-theme-text-secondary);
    }

    .task-tree__error {
        color: var(--b3-theme-danger);
    }

    .task-tree__empty {
        display: flex;
        flex-direction: column;
        align-items: center;
        padding: 60px 20px;
        gap: 16px;
    }

    .empty-icon {
        font-size: 64px;
        opacity: 0.5;
    }

    .empty-text {
        font-size: 16px;
        color: var(--b3-theme-text-secondary);
    }

    .task-tree__list {
        flex: 1;
        overflow-y: auto;
        padding: 8px;
    }

    @media (max-width: 768px) {
        .task-tree__stats {
            flex-direction: column;
        }

        .stat-item {
            flex-direction: row;
            justify-content: space-between;
            min-width: 100%;
        }

        .toolbar__filters,
        .toolbar__sort,
        .toolbar__actions {
            flex-direction: column;
        }

        .toolbar__filters select,
        .toolbar__sort select {
            min-width: 100%;
        }
    }
</style>
