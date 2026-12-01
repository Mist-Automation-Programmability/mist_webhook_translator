import { Component, ViewEncapsulation, ChangeDetectionStrategy } from '@angular/core';


@Component({
    selector: 'app-dashboard-help',
    templateUrl: './help.component.html',
    styleUrls: ['./../dashboard.component.css'],
    encapsulation: ViewEncapsulation.None,
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class HelpDialog {

  constructor(  ) { }


}


