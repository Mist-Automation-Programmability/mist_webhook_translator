import { Component, OnDestroy, OnInit, ViewChild, ChangeDetectionStrategy } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Router, ActivatedRoute } from "@angular/router";
import { MatPaginator } from '@angular/material/paginator';
import { MatTableDataSource } from '@angular/material/table';
import { MatChipInputEvent } from '@angular/material/chips';
import { COMMA, ENTER, SEMICOLON } from '@angular/cdk/keycodes';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Subscription } from 'rxjs';

import { ErrorDialog } from '../common/common-error';
import { WarningDialog, ConfirmData } from '../common/common-warning';
import { HelpDialog } from "./help/help.component";

export interface TopicElement {
  topic: string,
  sub_topic: string,
  name: string,
  channel: string
}

export interface TopicMeta {
  key: string,
  label: string,
  description: string
}

export type Tone = 'success' | 'warning' | 'danger' | 'pending';

export interface StatusTile {
  title: string,
  tone: Tone,
  label: string,
  detail: string
}

type LoadState = 'loading' | 'ready' | 'banned' | 'error';
type Notif = 'slack' | 'teams';

export const TOPICS: TopicMeta[] = [
  { key: 'alarms', label: 'Alarms', description: 'Alarms raised in the organization' },
  { key: 'audits', label: 'Audits', description: 'Configuration changes made by admins and API tokens' },
  { key: 'device-updowns', label: 'Device up/down', description: 'Devices connecting to or disconnecting from the cloud' },
  { key: 'device-events', label: 'Device events', description: 'Events reported by APs, switches and gateways' },
  { key: 'mxedge-events', label: 'Mist Edge events', description: 'Events reported by Mist Edges' },
];

@Component({
  selector: 'app-dashboard',
  templateUrl: './dashboard.component.html',
  styleUrls: ['./dashboard.component.css'],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false
})
export class DashboardComponent implements OnInit, OnDestroy {
  @ViewChild(MatPaginator) paginator: MatPaginator;

  readonly topicMeta = TOPICS;
  readonly separatorKeysCodes: number[] = [ENTER, COMMA, SEMICOLON];
  readonly displayedColumns: string[] = ['sub_topic', 'name', 'channel'];
  readonly slackHelpUrl = 'https://api.slack.com/messaging/webhooks#getting_started';
  readonly teamsHelpUrl = 'https://learn.microsoft.com/en-us/microsoftteams/platform/webhooks-and-connectors/how-to/add-incoming-webhook';
  readonly notifConfigs: { key: Notif, name: string, logo: string, placeholder: string, help: string }[] = [
    { key: 'slack', name: 'Slack', logo: '/static/images/slack.png', placeholder: 'https://hooks.slack.com/services/…', help: this.slackHelpUrl },
    { key: 'teams', name: 'Microsoft Teams', logo: '/static/images/teams_v2.png', placeholder: 'https://…', help: this.teamsHelpUrl },
  ];

  dataSource = new MatTableDataSource<TopicElement>();
  topicFilter = '';

  load_state: LoadState = 'loading';
  load_error = '';
  banned_message = '';

  url = '';
  org_id: string = "";
  org_name: string = "";

  mist_configured: boolean = false;
  mist_updated: boolean = false;
  mist_enabled: boolean = false;
  mist_error: string = "";
  slack_updated: boolean = false;
  teams_updated: boolean = false;
  topics_updated: boolean = false;

  selected_topic: string = ""
  topics: string[] = [];
  channels: string[] = [];

  default_topics: TopicElement[] = [];
  custom_settings = {
    topics_status: {},
    topics: [],
    slack_settings: {
      enabled: false,
      url: {}
    },
    teams_settings: {
      enabled: false,
      url: {}
    },
    mist_settings: {
      approved_admins: []
    }
  }

  mist_in_progress: boolean = true;
  saving: boolean = false;

  private _subscriptions = new Subscription();

  constructor(
    private _http: HttpClient,
    public _dialog: MatDialog,
    private _snackBar: MatSnackBar,
    private _router: Router,
    private _activatedRoute: ActivatedRoute
  ) { }

  //////////////////////////////////////////////////////////////////////////////
  /////           INIT
  //////////////////////////////////////////////////////////////////////////////

  ngOnInit() {
    this._subscriptions.add(
      this._activatedRoute.paramMap.subscribe(params => {
        this.org_id = params.get("org_id") || "";
        if (!this.org_id) this._router.navigate(["/select"]);
        else this.loadOrg();
      })
    );
  }

  ngOnDestroy(): void {
    this._subscriptions.unsubscribe();
  }

  loadOrg(): void {
    this.load_state = 'loading';
    this.load_error = '';
    this.mist_in_progress = true;
    this.mist_configured = false;
    this.mist_enabled = false;
    this.mist_updated = false;
    this.mist_error = '';
    this.slack_updated = false;
    this.teams_updated = false;
    this.topics_updated = false;
    this.selected_topic = '';
    this.getOrgSettings();
  }

  //////////////////////////////////////////////////////////////////////////////
  /////           STATUS
  //////////////////////////////////////////////////////////////////////////////
  get hasUnsavedChanges(): boolean {
    return this.slack_updated || this.teams_updated || this.topics_updated;
  }

  get canSave(): boolean {
    if (this.saving || this.mist_in_progress) return false;
    return this.hasUnsavedChanges || !this.mist_configured || this.mist_updated || !this.mist_enabled;
  }

  get webhookStatus(): StatusTile {
    const tile = { title: 'Mist webhook' };
    if (this.mist_in_progress) return { ...tile, tone: 'pending', label: 'Checking…', detail: 'Reading the webhook configuration from Mist' };
    if (this.mist_error) return { ...tile, tone: 'danger', label: 'Unknown', detail: this.mist_error };
    if (!this.mist_configured) return { ...tile, tone: 'danger', label: 'Not configured', detail: 'Enable at least one topic and save to create it' };
    if (!this.mist_enabled) return { ...tile, tone: 'danger', label: 'Disabled in Mist', detail: 'Save the configuration to enable it again' };
    if (this.mist_updated) return { ...tile, tone: 'warning', label: 'Update required', detail: 'Save the configuration to apply the topic changes in Mist' };
    return { ...tile, tone: 'success', label: 'Active', detail: 'Mist is sending webhooks to this app' };
  }

  get topicsStatus(): StatusTile {
    const tile = { title: 'Webhook topics' };
    const count = this.topics.length;
    const detail = count ? this.topics.map(t => this.topicLabel(t)).join(', ') : 'Add at least one webhook topic';
    if (this.topics_updated) return { ...tile, tone: 'warning', label: 'Unsaved changes', detail };
    if (!count) return { ...tile, tone: 'danger', label: 'No topic enabled', detail };
    return { ...tile, tone: 'success', label: `${count} enabled`, detail };
  }

  get notificationsStatus(): StatusTile {
    const tile = { title: 'Notifications' };
    const enabled = [];
    if (this.custom_settings.slack_settings.enabled) enabled.push('Slack');
    if (this.custom_settings.teams_settings.enabled) enabled.push('Teams');
    const detail = enabled.length ? enabled.join(' and ') : 'Enable Slack or Teams to receive messages';
    if (this.slack_updated || this.teams_updated) return { ...tile, tone: 'warning', label: 'Unsaved changes', detail };
    if (!enabled.length) return { ...tile, tone: 'danger', label: 'No destination', detail };
    return { ...tile, tone: 'success', label: 'Configured', detail };
  }

  get statusTiles(): StatusTile[] {
    return [this.webhookStatus, this.topicsStatus, this.notificationsStatus];
  }

  //////////////////////////////////////////////////////////////////////////////
  /////           COMMON
  //////////////////////////////////////////////////////////////////////////////
  private errorMessage(error: HttpErrorResponse): string {
    if (error.status === 0) return "Unable to reach the server. Check your connection and try again.";
    const body: any = error.error;
    if (body?.error && typeof body.error === 'string') return body.error;
    if (body?.detail) return body.detail;
    if (typeof body === 'string' && body && body.length < 200 && !body.trim().startsWith('<')) return body;
    return `The server returned an unexpected error (HTTP ${error.status}).`;
  }

  private isBanned(error: HttpErrorResponse): boolean {
    return error.status === 403 && !!error.error?.banned;
  }

  private showBanned(error: HttpErrorResponse): void {
    this.banned_message = error.error.error;
    this.load_state = 'banned';
  }

  parseError(error: HttpErrorResponse): void {
    if (error.status == 401) this.notAuthenticated();
    else if (this.isBanned(error)) this.showBanned(error);
    else if (error.status == 403) this._router.navigate(["/select"]);
    else this.openSnackBar(this.errorMessage(error), "Dismiss", 8000);
  }

  // Webhook endpoints may answer with an empty or plain-text body
  private parseJson(body: string): any {
    try {
      return body ? JSON.parse(body) : null;
    } catch {
      return null;
    }
  }

  //////////////////////////////////////////////////////////////////////////////
  /////           MIST WEBHOOK CONFIGURATION
  //////////////////////////////////////////////////////////////////////////////
  parseOrgWebhook(data: any): void {
    this.mist_in_progress = false;
    this.mist_error = '';
    if (data && data['url'] == this.url) {
      this.mist_configured = true;
      this.mist_updated = false;
      this.mist_enabled = data["enabled"];
      this.topics.forEach(topic => {
        if (!data["topics"].includes(topic)) this.mist_updated = true;
      })
    } else {
      this.mist_configured = false;
      this.mist_enabled = false;
      this.mist_updated = false;
    }
  }

  getOrgWebhook(): void {
    const org_id = this.org_id;
    this.mist_in_progress = true;
    this._http.get("/api/orgs/webhook/" + org_id, { responseType: 'text' }).subscribe({
      next: body => {
        if (org_id === this.org_id) this.parseOrgWebhook(this.parseJson(body));
      },
      error: error => {
        if (org_id !== this.org_id) return;
        this.mist_in_progress = false;
        this.mist_error = "Unable to read the webhook configuration from Mist";
        this.parseError(error);
      }
    })
  }

  configureOrgWebhook(): void {
    const org_id = this.org_id;
    const data: string[] = []
    for (const topic in this.custom_settings.topics_status) {
      if (this.custom_settings.topics_status[topic]) data.push(topic)
    }
    this.mist_in_progress = true;
    this._http.post("/api/orgs/webhook/" + org_id, { topics: data }, { responseType: 'text' }).subscribe({
      next: body => {
        if (org_id !== this.org_id) return;
        this.saving = false;
        // No topic means the webhook has been deleted from Mist
        this.parseOrgWebhook(data.length ? this.parseJson(body) : null);
        this.openSnackBar("Configuration saved", "OK");
      },
      error: error => {
        if (org_id !== this.org_id) return;
        this.saving = false;
        this.mist_in_progress = false;
        this.mist_error = "The settings were saved, but Mist rejected the webhook update";
        this.parseError(error);
      }
    })
  }

  //////////////////////////////////////////////////////////////////////////////
  /////           GET SETTINGS
  //////////////////////////////////////////////////////////////////////////////

  parseOrgSettings(data: any): void {
    if (this.org_id != data["org_id"]) {
      this.load_state = 'error';
      this.load_error = "The server returned the settings of another organization.";
      return;
    }
    this.org_name = data["org_name"];
    this.default_topics = data["default_topics"];
    this.custom_settings = data["settings"];
    this.url = data["url"];

    if (!this.custom_settings.mist_settings) this.custom_settings.mist_settings = { approved_admins: [] };
    if (!this.custom_settings.mist_settings.approved_admins) this.custom_settings.mist_settings.approved_admins = [];
    if (!Object.keys(this.custom_settings.slack_settings || {}).length) this.custom_settings.slack_settings = { enabled: false, url: {} }
    if (!Object.keys(this.custom_settings.teams_settings || {}).length) this.custom_settings.teams_settings = { enabled: false, url: {} }
    if (!this.custom_settings.slack_settings.url) this.custom_settings.slack_settings.url = {};
    if (!this.custom_settings.teams_settings.url) this.custom_settings.teams_settings.url = {};

    this.custom_settings["topics"] = this.parseTopics(this.default_topics, this.custom_settings["topics"] || {});
    if (this.topics.length) this.selectTopic(this.topics[0]);
    this.load_state = 'ready';
  }

  getOrgSettings(): void {
    const org_id = this.org_id;
    this._http.get("/api/orgs/settings/" + org_id).subscribe({
      next: data => {
        if (org_id !== this.org_id) return;
        this.parseOrgSettings(data);
        if (this.load_state === 'ready') this.getOrgWebhook();
      },
      error: (error: HttpErrorResponse) => {
        if (org_id !== this.org_id) return;
        if (error.status == 401) this.notAuthenticated();
        else if (this.isBanned(error)) this.showBanned(error);
        else {
          this.load_state = 'error';
          this.load_error = error.status === 404 || error.status === 403
            ? "This organization does not exist or your account is not an admin of it."
            : this.errorMessage(error);
        }
      }
    })
  }

  //////////////////////////////////////////////////////////////////////////////
  /////           ORG SETTINGS
  //////////////////////////////////////////////////////////////////////////////
  generateMissingChannelMessage(notif_name: string, missing_channels: string[]): string {
    if (missing_channels.length == 1) {
      return `${notif_name}: the channel "${missing_channels[0]}" has no incoming webhook URL.`;
    } else if (missing_channels.length > 1) {
      return `${notif_name}: the channels "${missing_channels.slice(0, -1).join('", "')}" and "${missing_channels.slice(-1)}" have no incoming webhook URL.`;
    }
    return "";
  }

  confirmOrgSettings(cb: () => void): void {
    const missing_channels = { teams: [], slack: [] };
    let missing_count = 0;
    for (const notif of ['slack', 'teams'] as Notif[]) {
      const settings = this.notifSettings(notif);
      if (!settings.enabled) continue;
      for (const channel in settings.url) {
        if (channel != "default" && !settings.url[channel]) {
          missing_channels[notif].push(channel);
          missing_count += 1;
        }
      }
    }

    if (missing_count == 0) cb();
    else {
      const message = [
        this.generateMissingChannelMessage("Slack", missing_channels.slack),
        this.generateMissingChannelMessage("Teams", missing_channels.teams),
        missing_count == 1
          ? "Messages assigned to this channel will not be delivered."
          : "Messages assigned to these channels will not be delivered.",
      ];
      this.openConfirm({ title: "Some channels are not configured", message, confirmLabel: "Save anyway" }, res => {
        if (res) cb();
      });
    }
  }

  saveOrgSettings(): void {
    if (!this.canSave) return;
    this.confirmOrgSettings(() => {
      const org_id = this.org_id;
      this.saving = true;
      this._http.post('/api/orgs/settings/' + org_id, this.custom_settings, { responseType: 'text' }).subscribe({
        next: () => {
          if (org_id !== this.org_id) return;
          this.topics_updated = false;
          this.slack_updated = false;
          this.teams_updated = false;
          this.configureOrgWebhook();
        },
        error: error => {
          if (org_id !== this.org_id) return;
          this.saving = false;
          this.parseError(error);
        }
      })
    })
  }

  deleteOrgSettings(): void {
    this.openConfirm({
      title: `Delete the configuration of ${this.org_name}?`,
      message: [
        "The webhook will be removed from Mist and all the topics and notification settings stored by this app will be deleted.",
        "This cannot be undone."
      ],
      confirmLabel: "Delete configuration",
      danger: true
    }, res => {
      if (!res) return;
      this.saving = true;
      this._http.delete("/api/orgs/settings/" + this.org_id, { responseType: 'text' }).subscribe({
        next: () => {
          this.saving = false;
          this.openSnackBar("Configuration deleted", "OK");
          this._router.navigate(["/select"]);
        },
        error: error => {
          this.saving = false;
          this.parseError(error);
        }
      })
    })
  }

  //////////////////////////////////////////////////////////////////////////////
  /////           NOTIFICATIONS
  //////////////////////////////////////////////////////////////////////////////
  notifSettings(notif: Notif): { enabled: boolean, url: {} } {
    return notif === 'slack' ? this.custom_settings.slack_settings : this.custom_settings.teams_settings;
  }

  toggleNotif(notif: Notif, new_status: boolean): void {
    this.notifSettings(notif).enabled = new_status;
    if (notif === 'slack') this.slack_updated = true;
    else this.teams_updated = true;
  }

  updateNotifUrl(notif: Notif, channel: string, e: any): void {
    const notif_settings = this.notifSettings(notif);
    const value = (e.target.value || '').trim();
    if (notif_settings.url[channel] != value) {
      notif_settings.url[channel] = value;
      if (notif === 'slack') this.slack_updated = true;
      else this.teams_updated = true;

      if (channel == "default") {
        for (const chan in notif_settings.url) {
          if (!notif_settings.url[chan]) notif_settings.url[chan] = value
        }
      }
    }
  }

  configuredChannelCount(notif: Notif): number {
    const urls = this.notifSettings(notif).url;
    return this.channels.filter(c => !!urls[c]).length;
  }

  isInvalidUrl(value: string): boolean {
    return !!value && !/^https:\/\/\S+$/i.test(value);
  }

  //////////////////////////////////////////////////////////////////////////////
  /////           PROCESS TOPICS
  //////////////////////////////////////////////////////////////////////////////

  topicLabel(topic: string): string {
    return this.topicMeta.find(t => t.key === topic)?.label || topic;
  }

  get availableTopics(): TopicMeta[] {
    return this.topicMeta.filter(t => !this.custom_settings.topics_status[t.key]);
  }

  get selectedTopicMeta(): TopicMeta | undefined {
    return this.topicMeta.find(t => t.key === this.selected_topic);
  }

  forwardedEventCount(topic: string): number {
    return this.custom_settings.topics.filter(t => t.topic == topic && t.channel).length;
  }

  eventCount(topic: string): number {
    return this.custom_settings.topics.filter(t => t.topic == topic).length;
  }

  parseTopics(default_topics: TopicElement[], configured_topics: {}): any[] {
    let custom_topics = [];
    if (Object.keys(configured_topics).length) {
      for (const topic in configured_topics) {
        for (const event in configured_topics[topic]) {
          const tmp = default_topics.filter(t => t.name == event && t.topic == topic)[0];
          custom_topics.push({
            "topic": topic,
            "sub_topic": tmp ? tmp["sub_topic"] : "",
            "name": event,
            "channel": configured_topics[topic][event]
          })
        }
      }
      // add the default topics missing from the saved configuration
      const missing_topics = default_topics.filter(({ name: id1 }) => !custom_topics.some(({ name: id2 }) => id2 === id1));
      missing_topics.forEach(topic => {
        topic["new"] = true;
        custom_topics.push(topic);
      })
    } else {
      custom_topics = default_topics;
    }

    this.channels = ["default", "critical", "warning", "info", "debug"];
    custom_topics.forEach(topic => {
      if (topic.channel && !this.channels.includes(topic.channel)) this.channels.push(topic.channel);
    })
    this.channels.forEach(channel => {
      if (!this.custom_settings.teams_settings.url[channel]) this.custom_settings.teams_settings.url[channel] = "";
      if (!this.custom_settings.slack_settings.url[channel]) this.custom_settings.slack_settings.url[channel] = "";
    })

    this.topics = this.topicMeta.map(t => t.key).filter(key => this.custom_settings.topics_status[key]);
    return custom_topics;
  }

  selectTopic(topic: string): void {
    this.selected_topic = topic;
    this.topicFilter = '';
    this.changeTopic();
  }

  changeTopic(): void {
    this.dataSource = new MatTableDataSource<TopicElement>(this.custom_settings.topics.filter(t => t.topic == this.selected_topic));
    this.dataSource.filterPredicate = (row, filter) =>
      `${row.sub_topic} ${row.name} ${row.channel}`.toLowerCase().includes(filter);
    setTimeout(() => this.dataSource.paginator = this.paginator);
  }

  applyTopicFilter(): void {
    this.dataSource.filter = this.topicFilter.trim().toLowerCase();
    this.dataSource.paginator?.firstPage();
  }

  setVisibleChannels(channel: string): void {
    this.dataSource.filteredData.forEach(row => row.channel = channel);
    this.topicsUpdated();
  }

  toggleTopic(topic: string, new_status: boolean): void {
    this.custom_settings.topics_status[topic] = new_status;
    this.topics_updated = true;
    this.topics = this.topicMeta.map(t => t.key).filter(key => this.custom_settings.topics_status[key]);
    this.mist_updated = this.mist_configured;
    if (new_status) this.selectTopic(topic);
    else this.selectTopic(this.topics[0] || '');
  }

  topicsUpdated(): void {
    this.topics_updated = true;
  }

  //////////////////////////////////////////////////////////////////////////////
  /////           APPROVED ADMINS
  //////////////////////////////////////////////////////////////////////////////
  add(event: MatChipInputEvent): void {
    const value = (event.value || '').trim();
    const admins: string[] = this.custom_settings.mist_settings.approved_admins;
    if (value && !admins.includes(value)) {
      admins.push(value);
      this.topics_updated = true;
    }
    event.chipInput!.clear();
  }

  remove(admin: string): void {
    const index = this.custom_settings.mist_settings.approved_admins.indexOf(admin);
    if (index >= 0) {
      this.custom_settings.mist_settings.approved_admins.splice(index, 1);
      this.topics_updated = true;
    }
  }

  //////////////////////////////////////////////////////////////////////////////
  /////           DIALOGS
  //////////////////////////////////////////////////////////////////////////////
  openError(message: string): void {
    this._dialog.open(ErrorDialog, { data: message, width: '440px', maxWidth: '95vw' });
  }

  openConfirm(data: ConfirmData, cb: (res: boolean) => void): void {
    const dialogRef = this._dialog.open(WarningDialog, { data, width: '480px', maxWidth: '95vw' });
    dialogRef.afterClosed().subscribe(result => cb(!!result));
  }

  openHelp(): void {
    this._dialog.open(HelpDialog, { width: '720px', maxWidth: '95vw', autoFocus: 'dialog' });
  }

  notAuthenticated(): void {
    this._router.navigate(["/login"]);
  }

  openSnackBar(message: string, action: string, duration: number = 4000) {
    this._snackBar.open(message, action, {
      duration,
      horizontalPosition: "center",
      verticalPosition: "bottom",
    });
  }
}
