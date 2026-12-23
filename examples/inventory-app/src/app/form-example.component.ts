import { Component, signal } from '@angular/core';
import { SignInComponent, SignInValue } from './generated/sign-in.component';

/** Hosts a second, independently generated component. Nothing is sent anywhere. */
@Component({
  selector: 'app-form-example',
  imports: [SignInComponent],
  template: `
    <h1>Form example</h1>
    <p>
      A generated Reactive Forms component. Its typed output is handled here; no request is sent.
    </p>
    <app-sign-in (submitted)="received.set($event)" />
    @if (received(); as value) {
      <p role="status" class="result">
        Received value for {{ value.email || '(empty email)' }}, remember me:
        {{ value.rememberMe }}.
      </p>
    }
  `,
  styles: `
    .result {
      margin-top: 16px;
    }
  `,
})
export class FormExampleComponent {
  readonly received = signal<SignInValue | null>(null);
}
