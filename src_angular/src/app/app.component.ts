import { Component, ChangeDetectionStrategy, OnInit } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { SessionService } from './services/session.service';

@Component({
    selector: 'app-root',
    templateUrl: './app.component.html',
    styleUrls: ['./app.component.css'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class AppComponent implements OnInit {
  authenticated = false;
  email = '';
  logging_out = false;

  constructor(
    private _http: HttpClient,
    private _router: Router,
    private _sessionService: SessionService
  ) { }

  ngOnInit(): void {
    this._sessionService.self.subscribe((self: any) => this.email = self?.email || '');
    this._router.events
      .pipe(filter(e => e instanceof NavigationEnd))
      .subscribe((e: NavigationEnd) => {
        this.authenticated = !e.urlAfterRedirects.startsWith('/login');
      });
  }

  logout(): void {
    this.logging_out = true;
    // Full reload so no organization data survives in memory after logout
    const done = () => window.location.assign('/login');
    this._http.post('/api/logout', {}, { responseType: 'text' }).subscribe({ next: done, error: done });
  }
}
