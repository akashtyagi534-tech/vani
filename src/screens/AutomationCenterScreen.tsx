import { useState } from 'react';
import {
  CheckCircle2,
  Play,
  Plus,
  RotateCcw,
  ShieldAlert,
  Trash2,
  XCircle,
} from 'lucide-react';
import { vaniCore, type AgentTask } from '../lib/core';
import { BUILTIN_MACROS } from '../lib/macros/engine';
import { Section, TopBar } from '../ui/kit';

export function AutomationCenterScreen() {
  const [goal, setGoal] = useState('');
  const [tasks, setTasks] = useState<AgentTask[]>(() => vaniCore.agent.listTasks());
  const [busyId, setBusyId] = useState('');
  const [notice, setNotice] = useState('');

  const refresh = () => setTasks(vaniCore.agent.listTasks());

  const handlePlanAndQueue = () => {
    if (!goal.trim()) {
      setNotice('Pehle task goal likho.');
      return;
    }
    const created = vaniCore.agent.planFromGoal(goal);
    setGoal('');
    refresh();
    setNotice(`Queued "${created.goal}" (${created.steps.length} steps, checkpointed).`);
  };

  const handleRun = async (taskId: string) => {
    setBusyId(taskId);
    try {
      const updated = await vaniCore.agent.runTask(taskId);
      refresh();
      setNotice(`Task status: ${updated.status} (step ${updated.currentStepIndex}/${updated.steps.length}).`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Task failed.');
    } finally {
      setBusyId('');
    }
  };

  const handleApprove = async (taskId: string, ok: boolean) => {
    vaniCore.agent.approveCurrentStep(taskId, ok);
    refresh();
    if (ok) {
      await handleRun(taskId);
    } else {
      setNotice('Sensitive step rejected & task cancelled.');
    }
  };

  return (
    <div className="screen pb-10">
      <TopBar title="Automation Center" />

      <div className="card tiny mb-3 muted">
        Single unified <strong>VaniAgentManager</strong> orchestrator with persistent checkpoints, retry, task history, and mandatory approval before sensitive actions. Zero competing background agents.
      </div>

      <Section title="1. Plan Multi-Step Task">
        <div className="card grid gap-2.5">
          <input
            className="input"
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            placeholder="e.g. Check daily briefing or send WhatsApp update"
            aria-label="Task goal"
          />
          <button type="button" className="btn btn-primary" onClick={handlePlanAndQueue}>
            <Plus size={15} /> Create Checkpointed Plan
          </button>
        </div>
      </Section>

      <Section title="2. Task Queue & History" hint={`${tasks.length} task(s)`}>
        {tasks.length === 0 ? (
          <div className="card tiny muted">No queued tasks yet. Create a plan above to test checkpoints &amp; approval interrupts.</div>
        ) : (
          <div className="grid gap-2">
            {tasks.map((task) => (
              <div key={task.id} className="card grid gap-2 tiny">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold truncate">{task.goal}</span>
                  <span className="pill">{task.status}</span>
                </div>
                <div className="grid gap-1">
                  {task.steps.map((s) => (
                    <div key={s.id} className="flex items-center justify-between gap-2 muted">
                      <span className="truncate">
                        {s.sensitive ? '⚠ ' : ''}
                        {s.title}
                      </span>
                      <span className="font-mono shrink-0">{s.status}</span>
                    </div>
                  ))}
                </div>
                {task.lastError && (
                  <div style={{ color: 'var(--warn)' }}>{task.lastError}</div>
                )}
                <div className="flex gap-2 flex-wrap">
                  {(task.status === 'pending' || task.status === 'failed') && (
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={busyId === task.id}
                      onClick={() => void handleRun(task.id)}
                    >
                      {task.status === 'failed' ? <RotateCcw size={13} /> : <Play size={13} />}
                      {task.status === 'failed' ? 'Resume / Retry' : 'Run'}
                    </button>
                  )}
                  {task.status === 'awaiting_approval' && (
                    <>
                      <button type="button" className="btn btn-primary" onClick={() => void handleApprove(task.id, true)}>
                        <ShieldAlert size={13} /> Approve Step
                      </button>
                      <button type="button" className="btn" onClick={() => void handleApprove(task.id, false)}>
                        <XCircle size={13} /> Reject
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ width: 30, height: 30 }}
                    aria-label={`Delete task ${task.goal}`}
                    onClick={() => {
                      vaniCore.agent.deleteTask(task.id);
                      refresh();
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section title="3. Built-In Device Macros" hint={`${BUILTIN_MACROS.length} available`}>
        <div className="grid gap-1.5">
          {BUILTIN_MACROS.slice(0, 6).map((m) => (
            <div key={m.id} className="card card-tight flex items-center justify-between gap-2 tiny">
              <div>
                <div className="font-semibold">{m.name}</div>
                <div className="muted">{m.intent}</div>
              </div>
              <span className="pill">{m.steps.length} steps</span>
            </div>
          ))}
        </div>
      </Section>

      {notice && (
        <div className="card card-tight tiny mt-2 flex items-center gap-2" role="status">
          <CheckCircle2 size={14} className="accent shrink-0" />
          <span>{notice}</span>
        </div>
      )}
    </div>
  );
}
