/**
 * 任务管理服务
 * 负责任务的CRUD操作、进度计算和数据持久化
 */

import {
    createDocWithMd,
    getBlockByID,
    getBlockKramdown,
    updateBlock,
    deleteBlock,
    setBlockAttrs,
    getBlockAttrs,
    getChildBlocks,
    sql,
    insertBlock
} from "@/api";
import type { Task, TaskFilter, TaskSort, TaskStats } from "@/types";
import { TaskStatus, TaskPriority } from "@/types";
import type { BlockId, DocumentId } from "@/types";

/**
 * 生成唯一ID
 */
function generateId(): string {
    return Date.now().toString(36) + Math.random().toString(36).substr(2);
}

/**
 * 序列化任务为Markdown格式
 */
function taskToMarkdown(task: Task): string {
    const statusIcon = task.status === TaskStatus.COMPLETED ? '[x]' : '[ ]';
    const priorityEmoji = getPriorityEmoji(task.priority);
    const deadlineStr = task.deadline ? ` 📅 ${task.deadline}` : '';
    const tagsStr = task.tags && task.tags.length > 0 ? ` 🏷️ ${task.tags.join(', ')}` : '';
    const hoursStr = task.estimatedHours ? ` ⏱️ ${task.estimatedHours}h` : '';

    let md = `${statusIcon} ${priorityEmoji} ${task.title}${deadlineStr}${tagsStr}${hoursStr}\n`;

    // 添加自定义属性（包括 description）
    md += `{: id="${task.id}" status="${task.status}" priority="${task.priority}"`;
    if (task.category) md += ` category="${task.category}"`;
    if (task.deadline) md += ` deadline="${task.deadline}"`;
    if (task.estimatedHours) md += ` estimatedHours="${task.estimatedHours}"`;
    if (task.actualHours) md += ` actualHours="${task.actualHours}"`;
    if (task.progress) md += ` progress="${task.progress}"`;
    if (task.completedAt) md += ` completedAt="${task.completedAt}"`;
    if (task.tags && task.tags.length > 0) md += ` tags="${task.tags.join(',')}"`;
    if (task.description) md += ` description="${task.description}"`;
    if (task.createdAt) md += ` createdAt="${task.createdAt}"`;
    if (task.updatedAt) md += ` updatedAt="${task.updatedAt}"`;
    md += `}\n`;

    return md;
}

/**
 * 从Markdown解析任务
 */
function markdownToTask(block: any): Task {
    const content = block.content || '';
    const attrs = block.ial || {};

    // 解析标题（去除复选框和表情符号）
    let title = content.replace(/^\[[x\s]\]\s*/, '').trim();
    title = title.replace(/^[^\w\s]*/, '').trim();

    // 从 ial 中解析 description（如果有转义需要处理）
    let description = attrs.description || '';
    // 如果 description 有换行符，可能被转义了
    if (description.includes('\\n')) {
        description = description.replace(/\\n/g, '\n');
    }
    if (description.includes('\\t')) {
        description = description.replace(/\\t/g, '\t');
    }

    return {
        id: attrs.id || block.id,
        parentId: attrs.parentId || null,
        title: title,
        description: description,
        status: attrs.status as TaskStatus || TaskStatus.NOT_STARTED,
        priority: parseInt(attrs.priority) || TaskPriority.MEDIUM,
        category: attrs.category || '',
        deadline: attrs.deadline || null,
        progress: parseInt(attrs.progress) || 0,
        createdAt: attrs.createdAt || block.created,
        updatedAt: attrs.updatedAt || block.updated,
        children: [],
        completedAt: attrs.completedAt || null,
        estimatedHours: attrs.estimatedHours ? parseFloat(attrs.estimatedHours) : undefined,
        actualHours: attrs.actualHours ? parseFloat(attrs.actualHours) : undefined,
        tags: attrs.tags ? attrs.tags.split(',').map((t: string) => t.trim()) : []
    };
}

/**
 * 获取优先级表情符号
 */
function getPriorityEmoji(priority: TaskPriority): string {
    switch (priority) {
        case TaskPriority.URGENT: return '🔴';
        case TaskPriority.HIGH: return '🟠';
        case TaskPriority.MEDIUM: return '🟡';
        case TaskPriority.LOW: return '🟢';
        default: return '⚪';
    }
}

/**
 * 计算任务及其所有子任务的进度
 */
export function calculateTaskProgress(task: Task): number {
    if (!task.children || task.children.length === 0) {
        // 没有子任务，进度根据状态决定
        if (task.status === TaskStatus.COMPLETED) return 100;
        if (task.status === TaskStatus.IN_PROGRESS) return 50;
        return 0;
    }

    // 有子任务，递归计算每个子任务的进度
    const totalProgress = task.children.reduce((sum, child) => {
        return sum + calculateTaskProgress(child);
    }, 0);

    return Math.round(totalProgress / task.children.length);
}

/**
 * 更新任务状态并计算进度
 * @param task - 要更新的任务
 * @param status - 新状态
 * @param parentTask - 可选的父任务,如果提供则递归更新父任务
 */
export function updateTaskStatus(task: Task, status: TaskStatus, parentTask?: Task): Task {
    task.status = status;
    if (status === TaskStatus.COMPLETED) {
        task.completedAt = new Date().toISOString();
        task.progress = 100;
    } else {
        task.completedAt = null;
    }

    // 递归更新父任务
    if (parentTask) {
        parentTask.progress = calculateTaskProgress(parentTask);
        // 更新父任务状态
        const allCompleted = parentTask.children.every(t => t.status === TaskStatus.COMPLETED);
        const anyInProgress = parentTask.children.some(t => t.status === TaskStatus.IN_PROGRESS);

        if (allCompleted) {
            parentTask.status = TaskStatus.COMPLETED;
            parentTask.completedAt = new Date().toISOString();
        } else if (anyInProgress) {
            parentTask.status = TaskStatus.IN_PROGRESS;
        } else {
            parentTask.status = TaskStatus.NOT_STARTED;
        }
        parentTask.updatedAt = new Date().toISOString();
    }

    task.updatedAt = new Date().toISOString();
    return task;
}

/**
 * 创建任务
 */
export async function createTask(
    notebookId: string,
    path: string,
    task: Partial<Task>
): Promise<Task> {
    const newTask: Task = {
        id: generateId(),
        parentId: task.parentId || null,
        title: task.title || '新任务',
        description: task.description || '',
        status: task.status || TaskStatus.NOT_STARTED,
        priority: task.priority || TaskPriority.MEDIUM,
        category: task.category || '',
        deadline: task.deadline || null,
        progress: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        children: [],
        completedAt: null,
        estimatedHours: task.estimatedHours,
        actualHours: task.actualHours,
        tags: task.tags || []
    };

    const md = taskToMarkdown(newTask);
    await createDocWithMd(notebookId, path, md);

    return newTask;
}

/**
 * 更新任务
 */
export async function updateTask(blockId: BlockId, updates: Partial<Task>): Promise<Task> {
    const block = await getBlockByID(blockId);
    const task = markdownToTask(block);

    const updatedTask: Task = {
        ...task,
        ...updates,
        // 保留原有的创建时间和任务ID
        id: task.id,
        createdAt: task.createdAt,
        updatedAt: new Date().toISOString()
    };

    const md = taskToMarkdown(updatedTask);
    await updateBlock('markdown', md, blockId);

    return updatedTask;
}

/**
 * 删除任务
 */
export async function deleteTask(blockId: BlockId): Promise<void> {
    await deleteBlock(blockId);
}

/**
 * 获取任务
 */
export async function getTask(blockId: BlockId): Promise<Task | null> {
    try {
        const block = await getBlockByID(blockId);
        const task = markdownToTask(block);

        // 递归加载子任务
        const children = await getChildBlocks(blockId);
        if (children && children.length > 0) {
            for (const child of children) {
                const childTask = await getTask(child.id);
                if (childTask) {
                    task.children.push(childTask);
                    childTask.parentId = task.id;
                }
            }
        }

        // 计算进度
        task.progress = calculateTaskProgress(task);

        return task;
    } catch (error) {
        console.error('Error fetching task:', error);
        return null;
    }
}

/**
 * 获取任务列表
 */
export async function getTasks(
    notebookId?: string,
    filter?: TaskFilter,
    sort?: TaskSort
): Promise<Task[]> {
    let sqlQuery = 'SELECT * FROM blocks WHERE type = "d"';

    if (notebookId) {
        sqlQuery += ` AND box = "${notebookId}"`;
    }

    // 应用过滤器
    if (filter) {
        if (filter.status) {
            const statuses = Array.isArray(filter.status) ? filter.status : [filter.status];
            sqlQuery += ` AND ial LIKE "%status=${statuses[0]}%"`;
        }
        if (filter.priority) {
            const priorities = Array.isArray(filter.priority) ? filter.priority : [filter.priority];
            sqlQuery += ` AND ial LIKE "%priority=${priorities[0]}%"`;
        }
        if (filter.category) {
            const categories = Array.isArray(filter.category) ? filter.category : [filter.category];
            sqlQuery += ` AND ial LIKE "%category=${categories[0]}%"`;
        }
        if (filter.search) {
            sqlQuery += ` AND content LIKE "%${filter.search}%"`;
        }
        if (filter.path) {
            // 路径过滤：只返回指定路径下的任务
            const path = filter.path === '/' ? '/' : filter.path;
            sqlQuery += ` AND hpath LIKE "${path}%"`;
            if (path !== '/') {
                // 确保不匹配子路径，例如 /abc/ 不匹配 /abcde/
                sqlQuery += ` AND (hpath LIKE "${path}/%" OR hpath LIKE "${path}")`;
            }
        }
    }

    const blocks = await sql(sqlQuery);
    const tasks: Task[] = [];

    for (const block of blocks) {
        if (block.ial && block.ial.includes('id=')) {
            const task = markdownToTask(block);
            tasks.push(task);
        }
    }

    // 应用排序
    if (sort) {
        tasks.sort((a, b) => {
            let comparison = 0;
            switch (sort.field) {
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
            return sort.order === 'asc' ? comparison : -comparison;
        });
    }

    return tasks;
}

/**
 * 获取任务统计
 */
export async function getTaskStats(notebookId?: string): Promise<TaskStats> {
    const tasks = await getTasks(notebookId);
    const stats: TaskStats = {
        total: tasks.length,
        completed: 0,
        inProgress: 0,
        notStarted: 0,
        cancelled: 0,
        overallProgress: 0
    };

    tasks.forEach(task => {
        switch (task.status) {
            case TaskStatus.COMPLETED:
                stats.completed++;
                break;
            case TaskStatus.IN_PROGRESS:
                stats.inProgress++;
                break;
            case TaskStatus.NOT_STARTED:
                stats.notStarted++;
                break;
            case TaskStatus.CANCELLED:
                stats.cancelled++;
                break;
        }
    });

    if (tasks.length > 0) {
        stats.overallProgress = Math.round(
            (stats.completed / stats.total) * 100
        );
    }

    return stats;
}

/**
 * 添加子任务
 */
export async function addChildTask(
    parentBlockId: BlockId,
    childTask: Partial<Task>
): Promise<Task> {
    const newTask: Task = {
        id: generateId(),
        parentId: parentBlockId,
        title: childTask.title || '子任务',
        description: childTask.description || '',
        status: childTask.status || TaskStatus.NOT_STARTED,
        priority: childTask.priority || TaskPriority.MEDIUM,
        category: childTask.category || '',
        deadline: childTask.deadline || null,
        progress: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        children: [],
        completedAt: null,
        estimatedHours: childTask.estimatedHours,
        actualHours: childTask.actualHours,
        tags: childTask.tags || []
    };

    const md = taskToMarkdown(newTask);
    await insertBlock('markdown', md, undefined, parentBlockId);

    return newTask;
}

/**
 * 批量更新任务状态
 */
export async function batchUpdateTaskStatus(
    blockIds: BlockId[],
    status: TaskStatus
): Promise<void> {
    for (const blockId of blockIds) {
        await updateTask(blockId, { status });
    }
}

/**
 * 导出任务数据
 */
export async function exportTasks(notebookId?: string): Promise<string> {
    const tasks = await getTasks(notebookId);
    return JSON.stringify(tasks, null, 2);
}

/**
 * 导入任务数据
 */
export async function importTasks(
    notebookId: string,
    path: string,
    tasksData: string
): Promise<number> {
    const tasks: Task[] = JSON.parse(tasksData);
    let importedCount = 0;

    for (const task of tasks) {
        await createTask(notebookId, path, task);
        importedCount++;
    }

    return importedCount;
}
