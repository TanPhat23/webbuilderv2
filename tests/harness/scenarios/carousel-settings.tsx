import { useState } from 'react';
import CarouselView from '@webbuilder/site-runtime/elements/views/CarouselView';
import type { CarouselElement } from '@webbuilder/site-runtime/types/elements';
import { seedEditor } from '../seed';
import type { Scenario } from '../scenario';

const COLORS = ['#fca5a5', '#fdba74', '#fde047', '#86efac', '#93c5fd', '#c4b5fd'];

function carousel(id: string, settings: CarouselElement['settings']): CarouselElement {
  return { id, type: 'Carousel', pageId: 'harness', content: '', styles: {}, settings, elements: [] } as unknown as CarouselElement;
}

function Slides() {
  return COLORS.map((color, i) => (
    <div key={color} data-slide={i} style={{ height: 80, background: color, display: 'grid', placeItems: 'center', font: '600 20px sans-serif' }}>
      {i + 1}
    </div>
  ));
}

/** A gallery whose slide follows page state, with thumbnails that set it, as page code would bind index/onIndexChange. */
function ControlledGallery() {
  const [index, setIndex] = useState(0);
  return (
    <div data-testid="gallery">
      <CarouselView
        element={carousel('controlled', { loop: false, withNavigation: true })}
        rootProps={{ id: 'controlled', 'data-element-id': 'controlled', index, onIndexChange: setIndex }}
        mode="preview"
      >
        {Slides()}
      </CarouselView>
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        {COLORS.map((color, i) => (
          <button
            key={color}
            type="button"
            data-thumb={i}
            aria-pressed={index === i}
            onClick={() => setIndex(i)}
            style={{ width: 40, height: 28, background: color, outline: index === i ? '2px solid #d70018' : 'none' }}
          />
        ))}
      </div>
      <output data-testid="gallery-index">{index}</output>
    </div>
  );
}

/** The live-site Carousel view: three per view (one below 600px) with a fast autoplay, and a plain one beside it. */
function CarouselSettingsStage() {
  return (
    <div style={{ padding: '24px 64px', display: 'grid', gap: 32 }}>
      <CarouselView
        element={carousel('responsive-autoplay', {
          slidesToShow: 3,
          slidesToScroll: 1,
          autoplay: true,
          autoplaySpeed: 1000,
          breakpoints: { '(max-width: 600px)': { slidesToShow: 1 } },
        })}
        rootProps={{ id: 'responsive-autoplay', 'data-element-id': 'responsive-autoplay' }}
        mode="preview"
      >
        {Slides()}
      </CarouselView>
      <ControlledGallery />
      <CarouselView
        element={carousel('plain', {})}
        rootProps={{ id: 'plain', 'data-element-id': 'plain' }}
        mode="preview"
      >
        {Slides()}
      </CarouselView>
    </div>
  );
}

export const carouselSettings: Scenario = {
  name: 'carousel-settings',
  description: 'Live-site Carousel honouring slidesToShow, breakpoints and autoplay.',
  seed: () => seedEditor({ elements: [] }),
  render: () => <CarouselSettingsStage />,
};
