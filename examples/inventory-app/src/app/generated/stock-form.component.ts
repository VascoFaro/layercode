import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';

export type StockFormField = 'name' | 'quantity';

let nextInstanceId = 0;

export interface StockFormValue {
  readonly name: string;
  readonly quantity: string;
}

@Component({
  selector: 'app-stock-form',
  templateUrl: './stock-form.component.html',
  styleUrl: './stock-form.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [ReactiveFormsModule],
})
export class StockFormComponent {
  @Output() readonly submitted = new EventEmitter<StockFormValue>();

  readonly form = new FormGroup({
    name: new FormControl<string>('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(40)] }),
    quantity: new FormControl<string>('', { nonNullable: true, validators: [Validators.min(0), Validators.max(9999)] }),
  });

  showAlertSuccess(): void {
    this.alertSuccessVisible.set(true);
  }

  hideAlertSuccess(): void {
    this.alertSuccessVisible.set(false);
  }

  private readonly fieldMessages: Readonly<Record<StockFormField, Readonly<Record<string, string>>>> = {
    name: { required: 'This field is required.', maxlength: 'Enter at most 40 characters.' },
    quantity: { min: 'Enter 0 or more.', max: 'Enter 9999 or less.' },
  };

  showFieldError(field: StockFormField): boolean {
    const control = this.form.controls[field];
    return control.invalid && (control.touched || control.dirty);
  }

  fieldError(field: StockFormField): string {
    const errors = this.form.controls[field].errors;
    if (!errors) {
      return '';
    }
    const first = Object.keys(errors)[0] ?? '';
    return this.fieldMessages[field][first] ?? 'Check this field.';
  }

  @Input() set submitting(value: boolean) {
    this.submittingState.set(value);
  }
  readonly submittingState = signal<boolean>(false);

  readonly alertSuccessVisible = signal<boolean>(false);

  /** Element ids, unique for every instance of the component on a page. */
  private readonly instanceId = String((nextInstanceId += 1));
  readonly domIds = {
    name: 'stock-form-name--' + this.instanceId,
    nameError: 'stock-form-name-error--' + this.instanceId,
    quantity: 'stock-form-quantity--' + this.instanceId,
    quantityError: 'stock-form-quantity-error--' + this.instanceId,
  } as const;

  onSubmit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.hideAlertSuccess();
      return;
    }
    this.submitted.emit(this.form.getRawValue());
    this.showAlertSuccess();
    this.form.reset();
  }
}
