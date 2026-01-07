/**
 * 任务优先级枚举
 */
export enum TaskPriority {
    LOW = 0,
    MEDIUM = 1,
    HIGH = 2,
    URGENT = 3
}

/**
 * 任务状态枚举
 */
export enum TaskStatus {
    NOT_STARTED = 'not_started',
    IN_PROGRESS = 'in_progress',
    COMPLETED = 'completed',
    CANCELLED = 'cancelled'
}

/**
 * 任务类别类型
 */
export type TaskCategory = string;

/**
 * 任务接口
 */
export interface Task {
    id: string;
    parentId: string | null;
    title: string;
    description: string;
    status: TaskStatus;
    priority: TaskPriority;
    category: TaskCategory;
    deadline: string | null;
    progress: number; // 0-100
    createdAt: string;
    updatedAt: string;
    children: Task[];
    completedAt: string | null;
    estimatedHours?: number;
    actualHours?: number;
    tags?: string[];
}

/**
 * 任务过滤器
 */
export interface TaskFilter {
    status?: TaskStatus | TaskStatus[];
    priority?: TaskPriority | TaskPriority[];
    category?: TaskCategory | TaskCategory[];
    deadline?: {
        before?: string;
        after?: string;
        on?: string;
    };
    search?: string;
    hasChildren?: boolean;
    isRoot?: boolean;
    path?: string; // 添加路径过滤
}

/**
 * 任务排序选项
 */
export interface TaskSort {
    field: 'title' | 'priority' | 'deadline' | 'createdAt' | 'updatedAt' | 'progress';
    order: 'asc' | 'desc';
}

/**
 * 任务统计信息
 */
export interface TaskStats {
    total: number;
    completed: number;
    inProgress: number;
    notStarted: number;
    cancelled: number;
    overallProgress: number;
}
