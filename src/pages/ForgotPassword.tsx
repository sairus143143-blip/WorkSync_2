import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeftIcon } from 'lucide-react';
import { AuthLayout } from '../components/auth/AuthLayout';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { useAuth } from '../contexts/AuthContext';
import { validateEmail } from '../utils/validation';

export function ForgotPassword() {
  const { sendPasswordReset } = useAuth();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    const nextError = validateEmail(email);
    setError(nextError);
    if (nextError) return;

    setLoading(true);
    setRequestError(null);
    try {
      await sendPasswordReset(email);
      setSent(true);
    } catch (requestFailure) {
      setRequestError(requestFailure instanceof Error ? requestFailure.message : 'Unable to send password reset instructions.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout title="Reset your password" description="Enter your account email and we'll send reset instructions." bordered>
      {sent ?
      <Alert tone="success" title="Request received">
          If this email exists, password reset instructions have been sent.
        </Alert> :

      <form onSubmit={onSubmit} noValidate className="space-y-5">
          {requestError && <Alert tone="danger" title={requestError} />}
          <Input
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="name@company.com"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (submitted) setError(validateEmail(e.target.value));
          }}
          error={error} />
        
          <Button type="submit" className="h-10 w-full" loading={loading}>
            {loading ? 'Sending…' : 'Send reset instructions'}
          </Button>
        </form>
      }

      <Link
        to="/login"
        className="mt-6 inline-flex items-center gap-1.5 rounded text-[13px] font-medium text-primary transition-colors duration-150 hover:text-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
        
        <ArrowLeftIcon className="h-3.5 w-3.5" aria-hidden />
        Return to login
      </Link>
    </AuthLayout>);

}