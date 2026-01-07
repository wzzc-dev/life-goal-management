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
    insertBlock,
    appendBlock,
    getIDsByHPath
} from "@/api";
import type { Task, TaskFilter, TaskSort, TaskStats } from "@/types";
import { TaskStatus, TaskPriority } from "@/types";
import type { BlockId, DocumentId } from "@/types";

/**
 * 生成唯一ID
 * 思源笔记块ID格式: yyyyMMddHHmmss-xxxxxxx (14位时间戳 + '-' + 7位随机字符)
 */
function generateId(): string {
    const now = new Date();
    const timestamp = now.getFullYear().toString() +
        (now.getMonth() + 1).toString().padStart(2, '0') +
        now.getDate().toString().padStart(2, '0') +
        now.getHours().toString().padStart(2, '0') +
        now.getMinutes().toString().padStart(2, '0') +
        now.getSeconds().toString().padStart(2, '0');
    
    // 生成7位随机字符串（小写字母和数字）
    const randomChars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    let randomPart = '';
    for (let i = 0; i < 7; i++) {
        randomPart += randomChars.charAt(Math.floor(Math.random() * randomChars.length));
    }
    
    return `${timestamp}-${randomPart}`;
}

/**
 * 检查是否为有效的思源笔记块ID
 * 格式: yyyyMMddHHmmss-xxxxxxx (14位时间戳 + '-' + 7位随机字符)
 */
function isValidBlockId(id: string): boolean {
    if (!id) return false;
    // 检查格式: 数字 + '-' + 字母数字
    const pattern = /^\d{14}-[a-z0-9]{7}$/;
    return pattern.test(id);
}

/**
 * 修复块的无效ID属性
 * 如果ial中的id无效，则更新为有效的块ID
 */
async function fixInvalidBlockId(block: any): Promise<void> {
    if (!block.ial) return;
    // 解析ial字符串获取属性
    const ialStr = block.ial;
    // 简单解析：查找 id="value"
    const idMatch = ialStr.match(/id="([^"]+)"/);
    if (!idMatch) return;
    const idInIal = idMatch[1];
    if (isValidBlockId(idInIal)) return; // 有效，无需修复
    
    // 无效ID，更新为块的ID
    await setBlockAttrs(block.id, { id: block.id });
    console.log(`[fixInvalidBlockId] 修复块 ${block.id} 的无效ID: ${idInIal} -> ${block.id}`);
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

    // 根据是否有父任务决定格式
    // 根任务：添加列表项前缀 "- "
    // 子任务：添加两个空格缩进和列表项前缀 "  - "
    let md: string;
    if (task.parentId && task.parentId.trim() !== '') {
        // 子任务：两个空格缩进 + 列表项标记
        md = `  - ${statusIcon} ${priorityEmoji} ${task.title}${deadlineStr}${tagsStr}${hoursStr}\n`;
    } else {
        // 根任务：列表项标记
        md = `- ${statusIcon} ${priorityEmoji} ${task.title}${deadlineStr}${tagsStr}${hoursStr}\n`;
    }

    // 添加自定义属性（包括 description）
    let ial = '{:';
    if (isValidBlockId(task.id)) {
        ial += ` id="${task.id}"`;
    }
    ial += ` status="${task.status}" priority="${task.priority}"`;
    if (task.category) ial += ` category="${task.category}"`;
    if (task.deadline) ial += ` deadline="${task.deadline}"`;
    if (task.estimatedHours) ial += ` estimatedHours="${task.estimatedHours}"`;
    if (task.actualHours) ial += ` actualHours="${task.actualHours}"`;
    if (task.progress) ial += ` progress="${task.progress}"`;
    if (task.completedAt) ial += ` completedAt="${task.completedAt}"`;
    if (task.tags && task.tags.length > 0) ial += ` tags="${task.tags.join(',')}"`;
    if (task.description) ial += ` description="${task.description}"`;
    if (task.createdAt) ial += ` createdAt="${task.createdAt}"`;
    if (task.updatedAt) ial += ` updatedAt="${task.updatedAt}"`;
    ial += '}\n';
    md += ial;

    return md;
}

/**
 * 从Markdown解析任务
 */
function markdownToTask(block: any): Task {
    const content = block.content || '';
    const attrs = block.ial || {};

    // 解析标题（去除复选框和表情符号）
    let title = content.replace(/^(- )?\[[x\s]\]\s*/, '').trim();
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

    // 确定任务ID：如果ial中的id有效则使用，否则使用块ID
    const idFromAttrs = attrs.id;
    const taskId = (idFromAttrs && isValidBlockId(idFromAttrs)) ? idFromAttrs : block.id;
    
    return {
        id: taskId,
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
 * 在指定路径的文档中插入任务块
 */
export async function createTask(
    notebookId: string,
    path: string,
    task: Partial<Task>
): Promise<Task> {
    console.log('[createTask] 开始创建任务', { notebookId, path, task });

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
    console.log('[createTask] 任务Markdown内容:', md);

    // 获取指定路径的文档ID
    let docId: string;
    try {
        console.log('[createTask] 尝试获取文档ID, 路径:', path);
        const ids = await getIDsByHPath(notebookId, path);
        console.log('[createTask] 获取到的文档IDs:', ids);

        if (!ids || ids.length === 0) {
            // 如果文档不存在,创建新文档
            console.log('[createTask] 文档不存在,创建新文档');
            docId = await createDocWithMd(notebookId, path, '# 任务列表\n');
            console.log('[createTask] 新文档创建成功, ID:', docId);
        } else {
            docId = ids[0];
            console.log('[createTask] 使用已存在的文档, ID:', docId);
        }
    } catch (error) {
        console.error('[createTask] 获取文档ID失败:', error);
        // 如果获取失败,尝试创建新文档
        try {
            docId = await createDocWithMd(notebookId, path, '# 任务列表\n');
            console.log('[createTask] 新文档创建成功, ID:', docId);
        } catch (createError) {
            console.error('[createTask] 创建文档失败:', createError);
            throw createError;
        }
    }

    let actualBlockId: string;
    
    // 如果有父任务ID,插入到父任务下作为子任务
    if (task.parentId) {
        // console.log('[createTask] 插入子任务, 父任务ID:', task.parentId);
        // const response = await insertBlock('markdown', md, undefined, undefined, task.parentId);
        // // 从响应中提取新块的ID
        // if (response && response.length > 0 && response[0].doOperations.length > 0) {
        //     actualBlockId = response[0].doOperations[0].id;
        // }
        const result = await addChildTask(task.parentId, task);
        console.log('[createTask] 添加子任务结果:', result);
        actualBlockId = result.id;
    } else {
        // 否则插入到文档末尾
        console.log('[createTask] 插入任务到文档末尾, 文档ID:', docId);
        const response = await appendBlock('markdown', md, docId);
        // 从响应中提取新块的ID
        if (response && response.length > 0 && response[0].doOperations.length > 0) {
            actualBlockId = response[0].doOperations[0].id;
        }
    }
    
    if (actualBlockId) {
        console.log('[createTask] 实际创建的块ID:', actualBlockId);
        // 更新任务ID为实际块ID
        newTask.id = actualBlockId;
        // 更新块的ial属性中的id值（合并模式，不会移除其他属性）
        await setBlockAttrs(actualBlockId, { id: actualBlockId });
    } else {
        console.error('[createTask] 无法获取新块的ID');
        // 回退：使用生成的ID
        actualBlockId = newTask.id;
    }

    // 调试：获取实际创建的块并记录其类型和内容
    let actualBlock = null;
    
    // 首先验证块ID是否有效
    if (!isValidBlockId(actualBlockId)) {
        console.error('[createTask] 无效的块ID格式:', actualBlockId);
        console.log('[createTask] 任务创建成功（使用初始数据）');
        return newTask;
    }
    
    let retryCount = 0;
    const maxRetries = 3;
    const retryDelay = 100; // 毫秒
    
    while (retryCount < maxRetries && !actualBlock) {
        try {
            actualBlock = await getBlockByID(actualBlockId);
            if (!actualBlock) {
                console.log(`[createTask] 获取块信息返回null，重试 ${retryCount + 1}/${maxRetries}`);
                retryCount++;
                if (retryCount < maxRetries) {
                    await new Promise(resolve => setTimeout(resolve, retryDelay));
                }
            }
        } catch (err) {
            console.error(`[createTask] 获取块信息失败（重试 ${retryCount + 1}/${maxRetries}）:`, err);
            retryCount++;
            if (retryCount < maxRetries) {
                await new Promise(resolve => setTimeout(resolve, retryDelay));
            }
        }
    }
    
    if (actualBlock) {
        console.log('[createTask] 实际块类型:', actualBlock.type);
        console.log('[createTask] 实际块内容:', actualBlock.content);
        console.log('[createTask] 实际块ial:', actualBlock.ial);
        
        // 从实际块重新创建任务对象，确保数据一致
        const finalTask = markdownToTask(actualBlock);
        console.log('[createTask] 任务创建成功');
        return finalTask;
    } else {
        console.error('[createTask] 获取块信息失败，使用初始数据');
        console.log('[createTask] 任务创建成功（使用初始数据）');
        return newTask;
    }
}

/**
 * 更新任务
 */
export async function updateTask(blockId: BlockId, updates: Partial<Task>): Promise<Task> {
    // 验证块ID
    if (!isValidBlockId(blockId)) {
        throw new Error(`无效的块ID格式: ${blockId}`);
    }
    
    const block = await getBlockByID(blockId);
    if (!block) {
        throw new Error(`找不到块: ${blockId}`);
    }
    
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
    // 验证块ID
    if (!isValidBlockId(blockId)) {
        console.error('[getTask] 无效的块ID格式:', blockId);
        return null;
    }
    
    try {
        const block = await getBlockByID(blockId);
        if (!block) {
            console.error('[getTask] 找不到块:', blockId);
            return null;
        }
        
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
 * @param notebookId - 笔记本ID (可选)
 * @param filter - 过滤器条件 (可选)
 * @param sort - 排序选项 (可选)
 */
export async function getTasks(
    notebookId?: string,
    filter?: TaskFilter,
    sort?: TaskSort
): Promise<Task[]> {
    // 查询列表项任务块（type = "i"）和列表块（type = "l"）
    // 列表项任务对应块类型 "i"，列表块对应块类型 "l"
    let sqlQuery = 'SELECT * FROM blocks WHERE type = "i"';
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

    // // 添加额外的条件：必须有任务相关的属性
    // sqlQuery += ` AND (ial LIKE "%status=%" OR ial LIKE "%priority=%" OR ial LIKE "%category=%")`;

    // console.log('[getTasks] SQL查询:', sqlQuery);
    
    const blocks = await sql(sqlQuery);
    console.log('[getTasks] 查询结果数量:', blocks?.length || 0);
    const tasks: Task[] = [];

    for (const block of blocks) {
        // 先尝试修复无效ID（如果存在）
        try {
            await fixInvalidBlockId(block);
        } catch (err) {
            console.warn(`修复块 ${block.id} 的ID时出错:`, err);
            // 继续处理，不中断
        }
        
        // 检查是否是有效的任务块
        // 放宽条件：只要有任务相关属性就认为是任务块
        if (block.ial && 
            (
             block.ial.includes('id=') || 
             block.ial.includes('status=') || 
             block.ial.includes('priority=') || 
             block.ial.includes('category='))) {
            
            console.log('[getTasks] 找到任务块:', {
                id: block.id, 
                type: block.type, 
                content: block.content?.substring(0, 50), 
                ial: block.ial
            });
            
            try {
                const task = markdownToTask(block);
                tasks.push(task);
            } catch (err) {
                console.warn(`解析任务块 ${block.id} 时出错:`, err);
                // 继续处理其他块
            }
        }
    }
    
    console.log('[getTasks] 最终解析出的任务数量:', tasks.length);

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
export async function getTaskStats(notebookId?: string, filter?: TaskFilter): Promise<TaskStats> {
    const tasks = await getTasks(notebookId, filter);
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
    const response = await appendBlock('markdown', md, parentBlockId);
    let actualBlockId: string;
    // 从响应中提取新块的ID
    if (response && response.length > 0 && response[0].doOperations.length > 0) {
        actualBlockId = response[0].doOperations[0].id;
    }
    
    if (actualBlockId) {
        console.log('[addChildTask] 实际创建的块ID:', actualBlockId);
        // 更新任务ID为实际块ID
        newTask.id = actualBlockId;
        // 更新块的ial属性中的id值（合并模式，不会移除其他属性）
        await setBlockAttrs(actualBlockId, { id: actualBlockId });
    } else {
        console.error('[addChildTask] 无法获取新块的ID');
        // 回退：使用生成的ID
        actualBlockId = newTask.id;
    }

    // 调试：获取实际创建的块并记录其类型和内容
    let actualBlock = null;
    
    // 首先验证块ID是否有效
    if (!isValidBlockId(actualBlockId)) {
        console.error('[addChildTask] 无效的块ID格式:', actualBlockId);
        return newTask;
    }
    
    let retryCount = 0;
    const maxRetries = 3;
    const retryDelay = 100; // 毫秒
    
    while (retryCount < maxRetries && !actualBlock) {
        try {
            actualBlock = await getBlockByID(actualBlockId);
            if (!actualBlock) {
                console.log(`[addChildTask] 获取块信息返回null，重试 ${retryCount + 1}/${maxRetries}`);
                retryCount++;
                if (retryCount < maxRetries) {
                    await new Promise(resolve => setTimeout(resolve, retryDelay));
                }
            }
        } catch (err) {
            console.error(`[addChildTask] 获取块信息失败（重试 ${retryCount + 1}/${maxRetries}）:`, err);
            retryCount++;
            if (retryCount < maxRetries) {
                await new Promise(resolve => setTimeout(resolve, retryDelay));
            }
        }
    }
    
    if (actualBlock) {
        console.log('[addChildTask] 实际块类型:', actualBlock.type);
        console.log('[addChildTask] 实际块内容:', actualBlock.content);
        console.log('[addChildTask] 实际块ial:', actualBlock.ial);
        
        // 从实际块重新创建任务对象，确保数据一致
        const finalTask = markdownToTask(actualBlock);
        return finalTask;
    } else {
        console.error('[addChildTask] 获取块信息失败，使用初始数据');
        return newTask;
    }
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
