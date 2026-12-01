import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';

export interface Org {
  org_id: string;
  name: string;
  banned?: boolean;
}

@Component({
    selector: 'app-org',
    templateUrl: './org.component.html',
    styleUrls: ['./org.component.css'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class OrgComponent implements OnInit {

  constructor(
    private _http: HttpClient,
    private _router: Router
  ) { }

  orgs: Org[] = [];
  search: string = "";
  loading: boolean = false;
  error_mess: string = "";

  ngOnInit(): void {
    this.loadOrgs()
  }

  get filteredOrgs(): Org[] {
    const term = this.search.trim().toLowerCase();
    if (!term) return this.orgs;
    return this.orgs.filter(org =>
      org.name.toLowerCase().includes(term) || org.org_id.toLowerCase().includes(term)
    );
  }

  loadOrgs(): void {
    this.orgs = [];
    this.error_mess = "";
    this.loading = true;
    this._http.get<Org[]>('/api/orgs').subscribe({
      next: data => {
        this.orgs = data || [];
        this.loading = false;
      },
      error: error => this.parseError(error)
    })
  }

  parseError(error: any): void {
    this.loading = false;
    if (error.status == 401) {
      this._router.navigate(["/login"]);
      return;
    }
    this.error_mess = error.status === 0
      ? "Unable to reach the server. Check your connection and try again."
      : "The server returned an unexpected error. Please try again.";
  }
}
