import { Component, ChangeDetectionStrategy } from '@angular/core';
import { MatDialogRef } from '@angular/material/dialog';

@Component({
    selector: 'login-2fa',
    templateUrl: 'login-2FA.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class TwoFactorDialog {
    public twoFactor: string;
    constructor(public dialogRef: MatDialogRef<TwoFactorDialog>) { }

    close2FA() {
        const code = (this.twoFactor || '').trim();
        if (code) this.dialogRef.close(code);
    }
    cancel2FA(): void {
        this.dialogRef.close();
    }
}