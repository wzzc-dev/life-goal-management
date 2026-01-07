<!--
任务编辑对话框
用于创建和编辑任务的详细信息
-->
<script lang="ts">
    import { onMount } from 'svelte';
    import type { Task, TaskCategory } from '@/types';
    import { TaskPriority, TaskStatus } from '@/types';
    import { updateTask, createTask } from '@/services/taskService';

    // app 参数保留供将来使用
    // export let app;
    export let notebookId: string;
    export let task: Task | null = null;
    export let onSave: (task: Task) => void;
    export let onCancel: () => void;

    let isEditMode = task !== null;
    let form: Partial<Task> = {
        title: '',
        description: '',
        status: TaskStatus.NOT_STARTED,
        priority: TaskPriority.MEDIUM,
        category: '',
        deadline: '',
        estimatedHours: 0,
        actualHours: 0,
        tags: []
    };

    let tagInput = '';
    let availableCategories = ['工作', '学习', '生活', '健康', '财务', '其他'];
    let errors: { [key: string]: string } = {};

    onMount(() => {
        if (task) {
            form = {
                title: task.title,
                description: task.description,
                status: task.status,
                priority: task.priority,
                category: task.category,
                deadline: task.deadline || '',
                estimatedHours: task.estimatedHours || 0,
                actualHours: task.actualHours || 0,
                tags: task.tags || []
            };
            isEditMode = true;
        } else {
            isEditMode = false;
        }
    });

    function validateForm(): boolean {
        errors = {};

        if (!form.title || form.title.trim() === '') {
            errors.title = '标题不能为空';
        }

        if (form.title && form.title.length > 100) {
            errors.title = '标题不能超过100个字符';
        }

        if (form.deadline && new Date(form.deadline) < new Date()) {
            errors.deadline = '截止日期不能早于当前时间';
        }

        if (form.estimatedHours && form.estimatedHours < 0) {
            errors.estimatedHours = '预估时间不能为负数';
        }

        if (form.actualHours && form.actualHours < 0) {
            errors.actualHours = '实际时间不能为负数';
        }

        return Object.keys(errors).length === 0;
    }

    async function handleSubmit() {
        if (!validateForm()) {
            return;
        }

        try {
            let savedTask: Task;

            if (isEditMode && task) {
                // 编辑模式
                savedTask = await updateTask(task.id, {
                    title: form.title,
                    description: form.description,
                    status: form.status,
                    priority: form.priority,
                    category: form.category,
                    deadline: form.deadline || null,
                    estimatedHours: form.estimatedHours,
                    actualHours: form.actualHours,
                    tags: form.tags
                });
            } else {
                // 创建模式
                savedTask = await createTask(notebookId, '/', {
                    title: form.title,
                    description: form.description,
                    status: form.status,
                    priority: form.priority,
                    category: form.category,
                    deadline: form.deadline || null,
                    estimatedHours: form.estimatedHours,
                    actualHours: form.actualHours,
                    tags: form.tags
                });
            }

            onSave(savedTask);
        } catch (error) {
            console.error('Error saving task:', error);
            alert('保存任务失败: ' + (error instanceof Error ? error.message : '未知错误'));
        }
    }

    function handleCancel() {
        onCancel();
    }

    function addTag() {
        if (tagInput.trim() && !form.tags?.includes(tagInput.trim())) {
            form.tags = [...(form.tags || []), tagInput.trim()];
            tagInput = '';
        }
    }

    function removeTag(tag: string) {
        form.tags = form.tags?.filter(t => t !== tag) || [];
    }

    function handleTagInputKeydown(event: KeyboardEvent) {
        if (event.key === 'Enter') {
            event.preventDefault();
            addTag();
        }
    }
</script>

<div class="task-dialog">
    <div class="task-dialog__header">
        <h3 class="task-dialog__title">
            {isEditMode ? '✏️ 编辑任务' : '➕ 创建任务'}
        </h3>
    </div>

    <div class="task-dialog__body">
        <form on:submit|preventDefault={handleSubmit}>
            <!-- 标题 -->
            <div class="form-group">
                <label class="form-label">
                    标题 <span class="form-label--required">*</span>
                </label>
                <input 
                    type="text" 
                    class="b3-text-field fn__block {errors.title ? 'b3-text-field--error' : ''}"
                    placeholder="输入任务标题"
                    bind:value={form.title}
                    maxlength="100"
                />
                {#if errors.title}
                    <div class="form-error">{errors.title}</div>
                {/if}
            </div>

            <!-- 描述 -->
            <div class="form-group">
                <label class="form-label">描述</label>
                <textarea 
                    class="b3-text-field fn__block"
                    placeholder="输入任务描述（可选）"
                    bind:value={form.description}
                    rows="4"
                ></textarea>
            </div>

            <!-- 状态和优先级 -->
            <div class="form-row">
                <div class="form-group form-group--half">
                    <label class="form-label">状态</label>
                    <select class="b3-select fn__block" bind:value={form.status}>
                        <option value={TaskStatus.NOT_STARTED}>📝 未开始</option>
                        <option value={TaskStatus.IN_PROGRESS}>🔄 进行中</option>
                        <option value={TaskStatus.COMPLETED}>✅ 已完成</option>
                        <option value={TaskStatus.CANCELLED}>❌ 已取消</option>
                    </select>
                </div>

                <div class="form-group form-group--half">
                    <label class="form-label">优先级</label>
                    <select class="b3-select fn__block" bind:value={form.priority}>
                        <option value={TaskPriority.URGENT}>🔴 紧急</option>
                        <option value={TaskPriority.HIGH}>🟠 高</option>
                        <option value={TaskPriority.MEDIUM}>🟡 中</option>
                        <option value={TaskPriority.LOW}>🟢 低</option>
                    </select>
                </div>
            </div>

            <!-- 类别和截止日期 -->
            <div class="form-row">
                <div class="form-group form-group--half">
                    <label class="form-label">类别</label>
                    <select class="b3-select fn__block" bind:value={form.category}>
                        <option value="">选择类别（可选）</option>
                        {#each availableCategories as category}
                            <option value={category}>{category}</option>
                        {/each}
                        <option value="custom">+ 自定义类别</option>
                    </select>
                </div>

                <div class="form-group form-group--half">
                    <label class="form-label">截止日期</label>
                    <input 
                        type="datetime-local" 
                        class="b3-text-field fn__block {errors.deadline ? 'b3-text-field--error' : ''}"
                        bind:value={form.deadline}
                    />
                    {#if errors.deadline}
                        <div class="form-error">{errors.deadline}</div>
                    {/if}
                </div>
            </div>

            <!-- 时间估算 -->
            <div class="form-row">
                <div class="form-group form-group--half">
                    <label class="form-label">预估时间（小时）</label>
                    <input 
                        type="number" 
                        class="b3-text-field fn__block {errors.estimatedHours ? 'b3-text-field--error' : ''}"
                        placeholder="0"
                        bind:value={form.estimatedHours}
                        min="0"
                        step="0.5"
                    />
                    {#if errors.estimatedHours}
                        <div class="form-error">{errors.estimatedHours}</div>
                    {/if}
                </div>

                <div class="form-group form-group--half">
                    <label class="form-label">实际时间（小时）</label>
                    <input 
                        type="number" 
                        class="b3-text-field fn__block {errors.actualHours ? 'b3-text-field--error' : ''}"
                        placeholder="0"
                        bind:value={form.actualHours}
                        min="0"
                        step="0.5"
                    />
                    {#if errors.actualHours}
                        <div class="form-error">{errors.actualHours}</div>
                    {/if}
                </div>
            </div>

            <!-- 标签 -->
            <div class="form-group">
                <label class="form-label">标签</label>
                <div class="tags-input">
                    <div class="tags-list">
                        {#each form.tags as tag (tag)}
                            <span class="tag">
                                {tag}
                                <button 
                                    type="button" 
                                    class="tag-remove"
                                    on:click={() => removeTag(tag)}
                                >
                                    ×
                                </button>
                            </span>
                        {/each}
                    </div>
                    <div class="tags-add">
                        <input 
                            type="text" 
                            class="b3-text-field"
                            placeholder="输入标签后按回车添加"
                            bind:value={tagInput}
                            on:keydown={handleTagInputKeydown}
                        />
                        <button 
                            type="button" 
                            class="b3-button b3-button--text"
                            on:click={addTag}
                        >
                            添加
                        </button>
                    </div>
                </div>
            </div>
        </form>
    </div>

    <div class="task-dialog__footer">
        <button class="b3-button b3-button--cancel" on:click={handleCancel}>
            取消
        </button>
        <button class="b3-button b3-button--primary" on:click={handleSubmit}>
            {isEditMode ? '💾 保存' : '➕ 创建'}
        </button>
    </div>
</div>

<style>
    .task-dialog {
        display: flex;
        flex-direction: column;
        height: 100%;
        background: var(--b3-theme-background);
    }

    .task-dialog__header {
        padding: 16px 20px;
        border-bottom: 1px solid var(--b3-border-color);
    }

    .task-dialog__title {
        margin: 0;
        font-size: 16px;
        font-weight: 600;
        color: var(--b3-theme-text);
    }

    .task-dialog__body {
        flex: 1;
        overflow-y: auto;
        padding: 20px;
    }

    .form-group {
        margin-bottom: 16px;
    }

    .form-group--half {
        flex: 1;
        min-width: 0;
    }

    .form-label {
        display: block;
        margin-bottom: 8px;
        font-size: 14px;
        font-weight: 500;
        color: var(--b3-theme-text);
    }

    .form-label--required::after {
        content: ' *';
        color: var(--b3-theme-danger);
    }

    .b3-text-field--error {
        border-color: var(--b3-theme-danger) !important;
    }

    .form-error {
        margin-top: 4px;
        font-size: 12px;
        color: var(--b3-theme-danger);
    }

    .form-row {
        display: flex;
        gap: 12px;
    }

    .tags-input {
        display: flex;
        flex-direction: column;
        gap: 8px;
    }

    .tags-list {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        min-height: 32px;
    }

    .tag {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 4px 8px;
        background: var(--b3-theme-surface);
        border: 1px solid var(--b3-border-color);
        border-radius: 12px;
        font-size: 12px;
        color: var(--b3-theme-text);
    }

    .tag-remove {
        background: none;
        border: none;
        cursor: pointer;
        color: var(--b3-theme-text-secondary);
        font-size: 16px;
        padding: 0;
        width: 16px;
        height: 16px;
        display: flex;
        align-items: center;
        justify-content: center;
        border-radius: 50%;
        transition: all 0.2s ease;
    }

    .tag-remove:hover {
        background: var(--b3-theme-danger);
        color: white;
    }

    .tags-add {
        display: flex;
        gap: 8px;
    }

    .tags-add .b3-text-field {
        flex: 1;
    }

    .task-dialog__footer {
        display: flex;
        justify-content: flex-end;
        gap: 12px;
        padding: 16px 20px;
        border-top: 1px solid var(--b3-border-color);
        background: var(--b3-theme-surface);
    }

    @media (max-width: 768px) {
        .form-row {
            flex-direction: column;
        }

        .form-group--half {
            min-width: 100%;
        }

        .task-dialog__footer {
            flex-direction: column-reverse;
        }

        .task-dialog__footer button {
            width: 100%;
        }
    }
</style>
