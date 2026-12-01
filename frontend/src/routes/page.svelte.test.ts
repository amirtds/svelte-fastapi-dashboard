import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/svelte';
import { tick } from 'svelte';
import Page from './+page.svelte';

vi.mock('chart.js/auto', () => ({
	default: class {
		data = { datasets: [{ data: [] }] };
		update() {}
		destroy() {}
	}
}));

function reading(humidity: number) {
	return { timestamp: '2026-01-01T12:00:00Z', temperature: 20, humidity, status: 'normal' };
}

describe('/+page.svelte', () => {
	let stream: EventTarget & { close: ReturnType<typeof vi.fn> };
	let finishSnapshot: (response: Response) => void;

	beforeEach(() => {
		stream = Object.assign(new EventTarget(), { close: vi.fn() });
		vi.stubGlobal('EventSource', vi.fn(() => stream));
		const pending = new Promise<Response>((resolve) => { finishSnapshot = resolve; });
		vi.stubGlobal('fetch', vi.fn().mockReturnValue(pending));
	});

	afterEach(() => {
		cleanup();
		vi.unstubAllGlobals();
	});

	function sendReading(humidity: number) {
		stream.dispatchEvent(new MessageEvent('sensor_update', { data: JSON.stringify(reading(humidity)) }));
	}

	test('should render h1', () => {
		render(Page);
		expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
	});

	test('closes the stream when leaving after the first snapshot', async () => {
		const page = render(Page);
		finishSnapshot(Response.json(reading(42)));
		await screen.findByText('42%');
		page.unmount();
		expect(stream.close).toHaveBeenCalledOnce();
	});

	test('leaving before the snapshot returns cancels both connections', () => {
		const page = render(Page);
		page.unmount();
		const request = vi.mocked(fetch).mock.calls[0][1];
		expect(request?.signal?.aborted).toBe(true);
		expect(stream.close).toHaveBeenCalledOnce();
	});

	test('a late snapshot does not replace the first live reading', async () => {
		render(Page);
		sendReading(52);
		await screen.findByText('52%');
		const snapshot = Response.json(reading(42));
		finishSnapshot(snapshot);
		await vi.waitFor(() => expect(snapshot.bodyUsed).toBe(true));
		await tick();
		expect(screen.getByText('52%')).toBeInTheDocument();
	});

	test('the stream still displays readings when the initial request returns an error', async () => {
		render(Page);
		finishSnapshot(new Response(null, { status: 503 }));
		sendReading(49);
		await screen.findByText('49%');
	});
});
