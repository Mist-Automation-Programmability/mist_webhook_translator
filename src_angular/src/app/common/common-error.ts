import { Component, Inject, ChangeDetectionStrategy } from '@angular/core';
import { MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';

export interface ErrorData {
    message: string
}

@Component({
    selector: 'common-error',
    templateUrl: 'common-error.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class ErrorDialog {

    constructor(
        public dialogRef: MatDialogRef<ErrorDialog>,
        @Inject(MAT_DIALOG_DATA) public data: ErrorData
    ) { }
    ok(): void {
        this.dialogRef.close();
    }

}