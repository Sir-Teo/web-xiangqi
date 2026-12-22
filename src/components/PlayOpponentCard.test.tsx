import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { PlayOpponentCard } from './PlayOpponentCard';

function render(overrides: Partial<Parameters<typeof PlayOpponentCard>[0]> = {}) {
    return renderToStaticMarkup(
        <PlayOpponentCard
            playerSide="red"
            aiStrength={3}
            playsHuman={false}
            aiToMove={false}
            paused={false}
            gameResult={null}
            moveNumber={0}
            onReview={vi.fn()}
            {...overrides}
        />
    );
}

describe('PlayOpponentCard', () => {
    it('names the opponent, its level and both sides', () => {
        const html = render();
        expect(html).toContain('Pikafish');
        expect(html).toContain('Medium · plays Black');
        expect(html).toContain('play Red');
    });

    it('says when the level plays like a person', () => {
        expect(render({ playsHuman: true })).toContain('Medium · plays like a person · Black');
    });

    it('says whose move it is', () => {
        expect(render()).toContain('Your move');
        expect(render({ aiToMove: true })).toContain('Pikafish is thinking…');
        expect(render({ aiToMove: true, paused: true })).toContain('Pikafish is paused');
    });

    it('offers the review once the game is over, from the player\'s side', () => {
        expect(render()).not.toContain('play-card-review');
        expect(render({ gameResult: 'red-wins', moveNumber: 31 })).toContain('You won');
        expect(render({ gameResult: 'red-wins', playerSide: 'black' })).toContain('Pikafish won');
        expect(render({ gameResult: 'draw' })).toContain('Draw');
        expect(render({ gameResult: 'black-wins' })).toContain('data-testid="play-card-review"');
    });
});
