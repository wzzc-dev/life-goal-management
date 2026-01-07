<!--
任务项组件
显示单个任务及其进度、状态等信息
-->
<script lang="ts">
    import { createEventDispatcher } from 'svelte';
    import { openTab, openMobileFileById, getFrontend } from 'siyuan';
    import type { Task, App } from '@/types';
    import { TaskStatus, TaskPriority } from '@/types';
    import { getBlockByID } from '@/api';
    import { updateTask, deleteTask } from '@/services/taskService';

    export let task: Task;
    export let level: number = 0;
    export let app: App;

    const dispatch = createEventDispatcher();

    const isMobile = getFrontend() === 'mobile' || getFrontend() === 'browser-mobile';

    let expanded = level < 2;
    let editing = false;
    let editTitle = task.title;
    let editDescription = task.description;

    const statusColors = {
        [TaskStatus.NOT_STARTED]: 'b3-card__info',
        [TaskStatus.IN_PROGRESS]: 'b3-card__warning',
        [TaskStatus.COMPLETED]: 'b3-card__success',
        [TaskStatus.CANCELLED]: 'b3-card__danger'
    };

    const priorityLabels = {
        [TaskPriority.LOW]: '低',
        [TaskPriority.MEDIUM]: '中',
        [TaskPriority.HIGH]: '高',
        [TaskPriority.URGENT]: '紧急'
    };

    function getStatusLabel(status: TaskStatus): string {
        switch (status) {
            case TaskStatus.NOT_STARTED: return '未开始';
            case TaskStatus.IN_PROGRESS: return '进行中';
            case TaskStatus.COMPLETED: return '已完成';
            case TaskStatus.CANCELLED: return '已取消';
        }
    }

    function toggleExpand() {
        expanded = !expanded;
    }

    function startEdit() {
        editing = true;
        editTitle = task.title;
        editDescription = task.description;
    }

    function cancelEdit() {
        editing = false;
        editTitle = task.title;
        editDescription = task.description;
    }

    async function saveEdit() {
        if (editTitle.trim() === '') return;

        try {
            // 调用 API 更新任务
            const updatedTask = await updateTask(task.id, {
                title: editTitle,
                description: editDescription
            });

            task.title = updatedTask.title;
            task.description = updatedTask.description;
            task.updatedAt = updatedTask.updatedAt;

            editing = false;
            dispatch('taskUpdate', task);
        } catch (error) {
            console.error('保存任务失败:', error);
            alert('保存任务失败，请重试');
        }
    }

    async function toggleStatus() {
        let newStatus: TaskStatus;
        switch (task.status) {
            case TaskStatus.NOT_STARTED:
                newStatus = TaskStatus.IN_PROGRESS;
                break;
            case TaskStatus.IN_PROGRESS:
                newStatus = TaskStatus.COMPLETED;
                break;
            case TaskStatus.COMPLETED:
                newStatus = TaskStatus.NOT_STARTED;
                break;
            default:
                newStatus = TaskStatus.NOT_STARTED;
        }

        try {
            // 调用 API 更新状态
            const updates: any = { status: newStatus };
            if (newStatus === TaskStatus.COMPLETED) {
                updates.completedAt = new Date().toISOString();
                updates.progress = 100;
            }

            const updatedTask = await updateTask(task.id, updates);

            task.status = updatedTask.status;
            task.updatedAt = updatedTask.updatedAt;
            task.completedAt = updatedTask.completedAt;
            task.progress = updatedTask.progress;

            dispatch('taskUpdate', task);
        } catch (error) {
            console.error('更新状态失败:', error);
            alert('更新状态失败，请重试');
        }
    }

    async function handleDelete() {
        if (confirm(`确定要删除任务"${task.title}"吗？`)) {
            try {
                // 调用 API 删除任务
                await deleteTask(task.id);

                dispatch('taskDelete', task.id);
            } catch (error) {
                console.error('删除任务失败:', error);
                alert('删除任务失败，请重试');
            }
        }
    }

    async function handleAddChild() {
        dispatch('childAdd', task.id);
    }

    function getProgressBarColor(progress: number): string {
        if (progress >= 100) return 'var(--b3-theme-success)';
        if (progress >= 75) return 'var(--b3-theme-primary)';
        if (progress >= 50) return 'var(--b3-theme-warning)';
        return 'var(--b3-theme-danger)';
    }

    async function handleTaskClick(e: MouseEvent) {
        e.stopPropagation(); // 防止事件冒泡
        console.log('Task clicked:', task.id);

        try {
            const block = await getBlockByID(task.id);
            if (!block) {
                console.error('Block not found:', task.id);
                return;
            }

            console.log('Block info:', block);
            console.log('Opening document root_id:', block.root_id);
            console.log('App object:', app);

            // 使用思源笔记的 API 打开文档
            if (isMobile) {
                console.log('Using mobile method');
                openMobileFileById(app, block.root_id);
            } else {
                console.log('Using desktop method');
                const tab = openTab({
                    app: app,
                    doc: {
                        id: block.root_id
                    }
                });
                console.log('Tab opened:', tab);
            }
        } catch (error) {
            console.error('Error opening document:', error);
        }
    }
</script>

<div class="task-item" class:task-item--collapsed={!expanded}>
    <div class="task-item__header" style="padding-left: {level * 20 + 10}px">
        {#if task.children && task.children.length > 0}
            <button class="task-item__expand-btn" on:click={(e) => { e.stopPropagation(); toggleExpand(); }}>
                {#if expanded}
                    ▼
                {:else}
                    ▶
                {/if}
            </button>
        {:else}
            <span style="width: 24px; display: inline-block;"></span>
        {/if}

        <input
            type="checkbox"
            class="task-item__checkbox"
            checked={task.status === TaskStatus.COMPLETED}
            on:change={toggleStatus}
            on:click={(e) => e.stopPropagation()}
        />

        <div class="task-item__content">
            {#if editing}
                <input 
                    type="text" 
                    class="task-item__edit-input"
                    bind:value={editTitle}
                    on:keydown={(e) => e.key === 'Enter' && saveEdit()}
                />
            {:else}
                <span
                    class="task-item__title task-item__title--link"
                    class:task-item__title--completed={task.status === TaskStatus.COMPLETED}
                    on:click={handleTaskClick}
                    on:keydown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            const mockEvent = new MouseEvent('click', {
                                bubbles: false,
                                cancelable: true
                            });
                            handleTaskClick(mockEvent);
                        }
                    }}
                    role="button"
                    tabindex="0"
                    title="点击跳转到文档"
                >
                    {task.title}
                </span>
            {/if}

            <div class="task-item__meta">
                <span class="task-item__status {statusColors[task.status]}">
                    {getStatusLabel(task.status)}
                </span>

                <span class="task-item__priority">
                    优先级: {priorityLabels[task.priority]}
                </span>

                {#if task.deadline}
                    <span class="task-item__deadline">
                        📅 {task.deadline}
                    </span>
                {/if}

                {#if task.tags && task.tags.length > 0}
                    <span class="task-item__tags">
                        🏷️ {task.tags.join(', ')}
                    </span>
                {/if}

                {#if task.estimatedHours}
                    <span class="task-item__hours">
                        ⏱️ {task.estimatedHours}h
                    </span>
                {/if}
            </div>

            <div class="task-item__progress">
                <div class="task-item__progress-bar">
                    <div 
                        class="task-item__progress-fill"
                        style="width: {task.progress}%; background-color: {getProgressBarColor(task.progress)}"
                    ></div>
                </div>
                <span class="task-item__progress-text">{task.progress}%</span>
            </div>

            <div class="task-item__actions">
                {#if editing}
                    <button class="b3-button b3-button--text" on:click={saveEdit}>
                        💾 保存
                    </button>
                    <button class="b3-button b3-button--text" on:click={cancelEdit}>
                        ❌ 取消
                    </button>
                {:else}
                    <button class="b3-button b3-button--text" on:click={startEdit} title="编辑">
                        ✏️
                    </button>
                    <button class="b3-button b3-button--text" on:click={handleAddChild} title="添加子任务">
                        ➕
                    </button>
                    <button class="b3-button b3-button--text task-item__delete-btn" on:click={handleDelete} title="删除">
                        🗑️
                    </button>
                {/if}
            </div>
        </div>
    </div>

    {#if task.description && expanded}
        <div class="task-item__description" style="padding-left: {level * 20 + 34}px">
            {task.description}
        </div>
    {/if}

    {#if expanded && task.children && task.children.length > 0}
        <div class="task-item__children">
            {#each task.children as child (child.id)}
                <svelte:self
                    task={child}
                    level={level + 1}
                    {app}
                    on:taskUpdate
                    on:taskDelete
                    on:childAdd
                />
            {/each}
        </div>
    {/if}
</div>

<style>
    .task-item {
        margin-bottom: 8px;
        border: 1px solid var(--b3-border-color);
        border-radius: 4px;
        background: var(--b3-theme-background);
        transition: all 0.2s ease;
    }

    .task-item:hover {
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
    }

    .task-item__header {
        display: flex;
        align-items: flex-start;
        padding: 12px 10px;
        gap: 8px;
    }

    .task-item__expand-btn {
        background: none;
        border: none;
        cursor: pointer;
        color: var(--b3-theme-text);
        font-size: 12px;
        padding: 4px;
        flex-shrink: 0;
        margin-top: 2px;
    }

    .task-item__checkbox {
        margin-top: 6px;
        cursor: pointer;
        flex-shrink: 0;
    }

    .task-item__content {
        flex: 1;
        min-width: 0;
    }

    .task-item__title {
        font-weight: 500;
        color: var(--b3-theme-text);
        display: block;
        margin-bottom: 4px;
    }

    .task-item__title--link {
        cursor: pointer;
        transition: all 0.2s ease;
        border-radius: 4px;
        padding: 2px 4px;
        margin: -2px -4px;
    }

    .task-item__title--link:hover {
        background: var(--b3-theme-hover);
        color: var(--b3-theme-primary);
        text-decoration: underline;
    }

    .task-item__title--completed {
        text-decoration: line-through;
        opacity: 0.7;
    }

    .task-item__title--completed.task-item__title--link:hover {
        text-decoration: underline line-through;
    }

    .task-item__edit-input {
        width: 100%;
        padding: 6px 8px;
        border: 1px solid var(--b3-border-color);
        border-radius: 4px;
        background: var(--b3-theme-surface);
        color: var(--b3-theme-text);
        font-size: 14px;
        margin-bottom: 4px;
    }

    .task-item__edit-input:focus {
        outline: none;
        border-color: var(--b3-theme-primary);
    }

    .task-item__meta {
        display: flex;
        align-items: center;
        gap: 12px;
        font-size: 12px;
        flex-wrap: wrap;
        margin-top: 4px;
    }

    .task-item__status {
        padding: 2px 8px;
        border-radius: 12px;
        background: var(--b3-theme-surface);
        font-weight: 500;
    }

    .task-item__priority,
    .task-item__deadline,
    .task-item__tags,
    .task-item__hours {
        color: var(--b3-theme-text-secondary);
        opacity: 0.8;
    }

    .task-item__progress {
        display: flex;
        align-items: center;
        gap: 8px;
        margin-top: 8px;
    }

    .task-item__progress-bar {
        flex: 1;
        height: 8px;
        background: var(--b3-theme-surface);
        border-radius: 4px;
        overflow: hidden;
    }

    .task-item__progress-fill {
        height: 100%;
        transition: width 0.3s ease;
    }

    .task-item__progress-text {
        font-size: 12px;
        font-weight: 600;
        color: var(--b3-theme-text);
        min-width: 40px;
        text-align: right;
    }

    .task-item__actions {
        display: flex;
        gap: 4px;
        margin-top: 8px;
        flex-wrap: wrap;
    }

    .task-item__actions button {
        padding: 4px 8px;
        font-size: 12px;
    }

    .task-item__delete-btn {
        color: var(--b3-theme-danger);
    }

    .task-item__delete-btn:hover {
        background: var(--b3-theme-danger);
        color: white;
    }

    .task-item__description {
        padding: 8px 10px;
        color: var(--b3-theme-text-secondary);
        font-size: 14px;
        line-height: 1.6;
        background: var(--b3-theme-surface);
        border-top: 1px solid var(--b3-border-color);
    }

    .task-item__children {
        padding-left: 0;
        margin-top: 8px;
    }

    @media (max-width: 768px) {
        .task-item__header {
            flex-direction: column;
            align-items: flex-start;
        }

        .task-item__meta {
            flex-direction: column;
            align-items: flex-start;
            gap: 4px;
        }

        .task-item__progress {
            flex-direction: column;
            align-items: flex-start;
        }
    }
</style>
