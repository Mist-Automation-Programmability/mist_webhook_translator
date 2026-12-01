import { Component, Inject, ChangeDetectionStrategy } from '@angular/core';
import { MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';

export interface ConfirmData {
    message: string[],
    title?: string,
    confirmLabel?: string,
    danger?: boolean
}

@Component({
    selector: 'common-warning',
    templateUrl: 'common-warning.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class WarningDialog {
    constructor(
        public dialogRef: MatDialogRef<WarningDialog>,
        @Inject(MAT_DIALOG_DATA) public data: ConfirmData
    ) { }

    
    ok(): void {
        this.dialogRef.close(true);
    }
    cancel(): void {
        this.dialogRef.close();
    }

}