import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Component } from 'react';
import EmptyState from '../ui/EmptyState';

/**
 * Catches rendering errors in the page below it, so one broken screen shows a
 * friendly message instead of a blank app.
 *
 * React concept: error boundaries must be class components. React calls
 * getDerivedStateFromError when a child throws while rendering.
 */
export default class ErrorBoundary extends Component {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error('FestFlow page crashed:', error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <main className="page">
        <EmptyState
          icon={AlertTriangle}
          title="Something went wrong on this page"
          message="Try again, or head back to the event catalogue."
          action={
            <button type="button" className="btn btn-secondary" onClick={() => this.setState({ hasError: false })}>
              <RotateCcw size={16} /> Try again
            </button>
          }
        />
      </main>
    );
  }
}
