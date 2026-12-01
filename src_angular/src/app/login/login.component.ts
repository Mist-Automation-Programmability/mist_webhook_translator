import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { UntypedFormBuilder, Validators } from '@angular/forms';
import { SessionService } from '../services/session.service'
import { TwoFactorDialog } from './login-2FA';

export interface TwoFactorData {
  twoFactor: string;
}

export interface HostElement {
  value: string,
  viewValue: string
}

@Component({
    selector: 'app-login',
    templateUrl: './login.component.html',
    styleUrls: ['./login.component.css'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})


export class LoginComponent implements OnInit {

  constructor(
    private _formBuilder: UntypedFormBuilder,
    private _http: HttpClient,
    private _router: Router,
    private _sessionService: SessionService,
    public _dialog: MatDialog
  ) { }

  github_url!: string;
  docker_url!: string;
  disclaimer!: string;
  host: string = "";
  show_password: boolean = false;
  loading: boolean = false;
  hosts_loading : boolean = true;
  hosts: HostElement[]  = [];

  // LOGIN FORM
  frmStepLogin = this._formBuilder.group({
    host: [''],
    username: [''],
    password: ['']
  });
  error_message = ''


  //// INIT ////
  ngOnInit(): void {
    this.frmStepLogin = this._formBuilder.group({
      host: ['api.mist.com', Validators.required],
      username: ['', [Validators.required, Validators.email]],
      password: ['', Validators.required]
    });
    this._http.get<any>("/api/disclaimer/").subscribe({
      next: data => {
        if (data.disclaimer) this.disclaimer = data.disclaimer;
        if (data.github_url) this.github_url = data.github_url;
        if (data.docker_url) this.docker_url = data.docker_url;
      }
    })
    this._http.get<HostElement[]>("/api/login/hosts/").subscribe({
      next: data => {
        this.hosts = data;
        this.hosts_loading = false;
      },
      error: () => {
        this.hosts_loading = false;
        this.error_message = "Unable to reach the server. Please try again later.";
      }
    })
  }

  //// COMMON ////
  check_host(): boolean {
    if (this.frmStepLogin.value.host != '') {
      return true;
    } else {
      return false;
    }
  }

  // RESET AUTHENTICATION FORM
  reset_response(): void {
    this.host = "";
    this.error_message = ''
  }

  // PARSE AUTHENTICATION RESPONSE FROM SERVER
  parse_response(data: any): void {
    this.loading = false;
    if ("error" in data) {
      this.frmStepLogin.controls['password'].reset('');
      this.error_message = data.error;
    } else if ("two_factor_required" in data && "two_factor_passed" in data) {
      if (data.two_factor_required == false || data.two_factor_passed == true) {
        this.authenticated(data)
      } else {
        this.open2FA()
      }
    } else {
      this.authenticated(data)
    }
  }

  // WHEN AUTHENTICATION IS NOT OK
  parse_error(error: any): void {
    this.loading = false;
    this.frmStepLogin.controls['password'].reset('');
    const body = error?.error;
    if (error?.status === 0) this.error_message = "Unable to reach the server. Please try again later.";
    else if (body?.detail) this.error_message = body.detail;
    else if (body?.error) this.error_message = body.error;
    else if (error?.status === 401 || error?.status === 400) this.error_message = "Invalid email or password.";
    else this.error_message = "Unable to sign in. Please try again.";
  }


  // WHEN AUTHENTICATION IS OK
  authenticated(data): void {
    this.loading = false;
    this._sessionService.selfSet(data);
    this._router.navigate(['/select']);
  }

  //// AUTHENTICATION ////
  submitCredentials(): void {
    this.reset_response();
    if (this.frmStepLogin.invalid) {
      this.frmStepLogin.markAllAsTouched();
      return;
    }
    if (this.check_host()) {
      this.loading = true;
      this._http.post<any>('/api/login/', { host: this.frmStepLogin.value.host, username: this.frmStepLogin.value.username, password: this.frmStepLogin.value.password }).subscribe({
        next: data => this.parse_response(data),
        error: error => this.parse_error(error)
      })
    }
  }
  submit2FA(twoFactor: number): void {
    if (this.check_host()) {
      this.loading = true;
      this._http.post<any>('/api/login/', { host: this.frmStepLogin.value.host, username: this.frmStepLogin.value.username, password: this.frmStepLogin.value.password, two_factor_code: twoFactor }).subscribe({
        next: data => this.parse_response(data),
        error: error => this.parse_error(error)
      })
    }
  }

  //// DIALOG BOX ////
  open2FA(): void {
    const dialogRef = this._dialog.open(TwoFactorDialog, { width: '360px', maxWidth: '95vw' });
    dialogRef.afterClosed().subscribe(result => {
      if (result) { this.submit2FA(result) }
    });
  }
}