import {
  Component,
  signal,
  inject,
  computed,
} from '@angular/core';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { FormsModule } from '@angular/forms';
import { faPlus } from '@fortawesome/free-solid-svg-icons';
import { LanguageService, ToolContent } from '@pockly/shared';
import { TOOL_CONTENT } from '../../../config/tool-content';
import type { Translations } from '../../../translations';
import { ProductivityStore } from '../../../services/productivity.store';
import { ProductivitySync } from '../../ui/productivity-sync/productivity-sync';
import { DragDropModule } from '@angular/cdk/drag-drop';
import { TaskColumn } from '../../ui/task-column/task-column';
import { CreateTaskForm, CreateTaskData } from '../../ui/create-task-form/create-task-form';
import { TaskDetail } from '../../ui/task-detail/task-detail';
import { Task, Horizon, generateId } from './task.model';

@Component({
  selector: 'app-board',
  standalone: true,
  imports: [FormsModule, DragDropModule, TaskColumn, CreateTaskForm, TaskDetail, FaIconComponent, ToolContent, ProductivitySync],
  templateUrl: './board.html',
  styleUrl: './board.css',
})
export class Board {
  readonly faPlus = faPlus;

  private languageService = inject(LanguageService);
  private store = inject(ProductivityStore);
  t = computed(() => this.languageService.getTranslations() as unknown as Translations);

  content = computed(() => TOOL_CONTENT[this.languageService.language()].board);
  tasks = this.store.tasks;
  private activeTaskId = signal<string | null>(null);
  activeTask = computed(() => this.tasks().find((task) => task.id === this.activeTaskId()) ?? null);
  showCreateForm = signal(false);
  showDetail = signal(false);

  somedayTasks = computed(() => this.tasks().filter((task) => task.horizon === 'someday'));
  weekTasks = computed(() => this.tasks().filter((task) => task.horizon === 'week'));
  todayTasks = computed(() => this.tasks().filter((task) => task.horizon === 'today'));

  createTask(data: CreateTaskData): void {
    const task: Task = {
      id: generateId(),
      title: data.title,
      description: data.description,
      priority: data.priority,
      horizon: 'today',
      checklist: data.checklist,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    this.store.updateTasks((tasks) => [task, ...tasks]);
  }

  updateTask(updated: Task): void {
    updated = { ...updated, updatedAt: Date.now() };
    this.store.updateTasks((tasks) => tasks.map((task) => (task.id === updated.id ? updated : task)));
  }

  deleteTask(id: string): void {
    this.store.updateTasks((tasks) => tasks.filter((task) => task.id !== id));
    if (this.activeTask()?.id === id) {
      this.activeTaskId.set(null);
      this.showDetail.set(false);
    }
  }

  moveTask(taskId: string, newHorizon: Horizon): void {
    this.store.updateTasks((tasks) =>
      tasks.map((task) => (task.id === taskId ? { ...task, horizon: newHorizon, updatedAt: Date.now() } : task)),
    );
  }

  onTaskClicked(taskId: string): void {
    this.activeTaskId.set(taskId);
    this.showDetail.set(true);
  }

  onTaskDropped(event: { taskId: string; newHorizon: Horizon; reorderedTasks: Task[] }): void {
    this.store.updateTasks((tasks) => {
      const withoutDragged = tasks.filter((task) => task.id !== event.taskId);
      return this.mergeHorizonTasks(withoutDragged, event.newHorizon, event.reorderedTasks);
    });
  }

  onColumnReordered(reorderedTasks: Task[], horizon: Horizon): void {
    this.store.updateTasks((tasks) => this.mergeHorizonTasks(tasks, horizon, reorderedTasks));
  }

  private mergeHorizonTasks(tasks: Task[], horizon: Horizon, reordered: Task[]): Task[] {
    const result: Task[] = [];
    let reorderedIndex = 0;
    for (const task of tasks) {
      if (task.horizon === horizon) {
        if (reorderedIndex < reordered.length) {
          result.push(reordered[reorderedIndex++]);
        }
      } else {
        result.push(task);
      }
    }
    while (reorderedIndex < reordered.length) {
      result.push(reordered[reorderedIndex++]);
    }
    return result;
  }

  onTaskSaved(updated: Task): void {
    this.updateTask(updated);
    this.showDetail.set(false);
    this.activeTaskId.set(null);
  }

  onDetailClosed(): void {
    this.showDetail.set(false);
    this.activeTaskId.set(null);
  }

}
