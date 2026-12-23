import { ChangeDetectionStrategy, Component, EventEmitter, Output } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';

export interface SignInValue {
  readonly email: string;
  readonly password: string;
  readonly rememberMe: boolean;
}

@Component({
  selector: 'app-sign-in',
  templateUrl: './sign-in.component.html',
  styleUrl: './sign-in.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [ReactiveFormsModule],
})
export class SignInComponent {
  @Output() readonly submitted = new EventEmitter<SignInValue>();

  readonly form = new FormGroup({
    email: new FormControl<string>('', { nonNullable: true }),
    password: new FormControl<string>('', { nonNullable: true }),
    rememberMe: new FormControl<boolean>(false, { nonNullable: true }),
  });

  onSubmit(): void {
    this.submitted.emit(this.form.getRawValue());
  }
}
