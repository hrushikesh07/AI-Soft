import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { firstValueFrom, Observable } from 'rxjs';

const COLORS = ['#1769ff', '#ffa51f', '#ef4444', '#12b76a', '#7c4ddb', '#8a94a8'];
const isOpen = (p: any) => !['merged', 'closed'].includes(p.status);

@Component({ selector: 'app-root', imports: [DatePipe], templateUrl: './app.html', styleUrl: './app.scss',
  host: { '(document:keydown)': 'key($event)', '[class.dark]': 'dark()' } })
export class App {
  private http = inject(HttpClient);
  nav = ['Dashboard', 'Git Connections', 'Repositories', 'Pull Requests', 'AI Reviews', 'Risk Analysis', 'QA Test Plans', 'AI Assistant', 'Settings'];
  tabs = ['Overview', 'Risk & Impact', 'Test Cases', 'QA Checklist', 'Charts'];
  view = signal('Dashboard'); tab = signal('Overview'); dark = signal(false);
  settings = signal<any>({ provider: 'claude', model: 'claude-sonnet-5-6' });
  data = signal<any>({ user: '', repos: [], pulls: [], failed: 0 });
  synced = signal<Date | null>(null);
  search = signal(''); repo = signal(''); filter = signal('all');
  picked = signal(''); answer = signal(''); busy = signal(''); error = signal('');
  hour = new Date().getHours();
  greeting = this.hour < 12 ? 'Good Morning' : this.hour < 17 ? 'Good Afternoon' : 'Good Evening';

  pulls = computed<any[]>(() => this.data().pulls);
  open = computed(() => this.pulls().filter(isOpen));
  reviewed = computed(() => this.pulls().filter(p => p.review));
  pending = computed(() => this.open().filter(p => !p.review));
  listed = computed(() => this.pulls().filter(p =>
    (!this.repo() || p.repo === this.repo()) && (this.filter() === 'all' || p.status === this.filter()) &&
    (this.view() !== 'AI Reviews' && this.view() !== 'QA Test Plans' || p.review) &&
    `${p.repo} #${p.number} ${p.title} ${p.author}`.toLowerCase().includes(this.search().toLowerCase())));
  selected = computed(() => this.pulls().find(p => this.id(p) === this.picked()) ?? this.reviewed()[0]);
  cards = computed(() => [
    { n: this.data().repos.length, label: 'Repositories', icon: '⑂', c: COLORS[4] },
    { n: this.open().length, label: 'Open PRs', icon: '⇅', c: COLORS[0] },
    { n: this.open().filter(p => ['High', 'Critical'].includes(p.review?.risk_level)).length, label: 'High-Risk PRs', icon: '⚠', c: COLORS[1] },
    { n: this.open().filter(p => p.review?.qa_areas.length).length, label: 'QA Reviews Needed', icon: '✓', c: COLORS[3] }]);
  statuses = computed(() => [['open', 'Open'], ['review', 'Review Requested'], ['changes', 'Changes Requested'], ['approved', 'Approved'], ['merged', 'Merged'], ['closed', 'Closed']]
    .map(([key, label], i) => ({ key, label, c: COLORS[i], n: this.pulls().filter(p => p.status === key).length })));
  risks = computed(() => ['Low', 'Medium', 'High', 'Critical'].map((label, i) =>
    ({ label, c: [COLORS[3], COLORS[1], COLORS[2], COLORS[4]][i], n: this.reviewed().filter(p => p.review.risk_level === label).length })));
  donuts = computed(() => [
    { title: 'PR Status Overview', unit: 'Total PRs', items: this.statuses(), total: this.pulls().length },
    { title: 'Risk Distribution', unit: 'Analyzed PRs', items: this.risks(), total: this.reviewed().length }]);
  trend = computed(() => {
    const days = [...Array(7)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() - 6 + i); return d; });
    const count = (k: string) => days.map(d => this.pulls().filter(p => p[k] && new Date(p[k]).toDateString() === d.toDateString()).length);
    const made = count('created'), merged = count('merged'), max = Math.max(1, ...made, ...merged);
    const line = (v: number[]) => v.map((n, i) => `${20 + i * 46},${110 - n / max * 100}`).join(' ');
    return { days, max, made: line(made), merged: line(merged) };
  });

  constructor() { this.init(); }
  id(p: any) { return `${p.repo}#${p.number}`; }
  donut(items: any[], total: number) {
    let at = 0;
    return total ? `conic-gradient(${items.map(x => `${x.c} ${at}% ${at += x.n / total * 100}%`).join()})` : '#dde3ef';
  }
  pct(n: number, total: number) { return total ? Math.round(n / total * 100) : 0; }
  scores(r: any) { return Object.entries(r.scores as Record<string, number>).map(([k, v], i) => ({ k, v, c: COLORS[[0, 3, 1, 4][i % 4]] })); }
  show(t: string) { return this.tab() === t; }
  go(v: string) { this.view.set(v); this.repo.set(''); this.filter.set('all'); this.tab.set(v === 'QA Test Plans' ? 'Test Cases' : v === 'Risk Analysis' ? 'Risk & Impact' : 'Overview'); }
  key(e: KeyboardEvent) {
    if ((e.metaKey || e.ctrlKey) && e.key === 'k') { e.preventDefault(); document.querySelector<HTMLInputElement>('#search')?.focus(); }
  }
  val(e: Event) { return (e.target as HTMLInputElement).value; }
  set(k: string, e: Event) { this.settings.update(s => ({ ...s, [k]: this.val(e) })); }
  private async run<T>(label: string, req: Observable<T>): Promise<T | undefined> {
    this.busy.set(label); this.error.set('');
    try { return await firstValueFrom(req); }
    catch (e: any) { this.error.set(e.error?.detail ?? 'Request failed. Check that the API is running.'); return undefined; }
    finally { this.busy.set(''); }
  }
  async init() {
    const s = await this.run<any>('Loading', this.http.get('/api/settings'));
    if (!s) return;
    this.settings.set(s);
    if (s.connected) await this.sync(); else this.view.set('Settings');
  }
  async sync() {
    const d = await this.run<any>('Syncing with GitHub', this.http.get('/api/dashboard'));
    if (d) { this.data.set(d); this.synced.set(new Date()); }
  }
  async save() {
    const s = await this.run<any>('Saving', this.http.put('/api/settings', this.settings()));
    if (s) { this.settings.set(s); this.go('Dashboard'); await this.sync(); }
  }
  async logout() {
    if (await this.run('Logging out', this.http.delete('/api/settings'))) location.reload();
  }
  async review(p: any) {
    const r = await this.run<any>(`Reviewing #${p.number}`, this.http.post(`/api/repos/${p.repo}/pulls/${p.number}/review`, {}));
    if (!r) return false;
    this.data.update(d => ({ ...d, pulls: d.pulls.map((x: any) => this.id(x) === this.id(p) ? { ...x, review: r } : x) }));
    this.picked.set(this.id(p));
    return true;
  }
  async reviewAll() { for (const p of this.pending()) if (!await this.review(p)) break; }
  select(p: any) { if (this.busy()) return; this.picked.set(this.id(p)); this.answer.set(''); if (!p.review) this.review(p); }
  async ask(q: string) {
    const p = this.selected();
    if (!q.trim() || !p || this.busy()) return;
    this.answer.set('');
    const r = await this.run<any>('Reading the diff', this.http.post(`/api/repos/${p.repo}/pulls/${p.number}/ask`, { question: q }));
    if (r) this.answer.set(r.answer);
  }
}
