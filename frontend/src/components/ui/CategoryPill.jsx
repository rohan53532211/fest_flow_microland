/** Small category label. The dot uses the parent's `--hue` colour (set from the category). */
export default function CategoryPill({ category }) {
  return (
    <span className="category-pill">
      <span className="swatch" /> {category}
    </span>
  );
}
