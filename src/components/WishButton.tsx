type Props = { name: string; wanted: boolean; onToggle: () => void };

export default function WishButton({ name, wanted, onToggle }: Props) {
  return (
    <button
      className={wanted ? "wish on" : "wish"}
      aria-pressed={wanted}
      aria-label={`${name} on my wishlist`}
      title={wanted ? "Remove from wishlist" : "Add to wishlist"}
      onClick={onToggle}
    >
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <path
          d="M12 20.5S3.5 15.4 3.5 9.3A4.8 4.8 0 0 1 12 6.4a4.8 4.8 0 0 1 8.5 2.9c0 6.1-8.5 11.2-8.5 11.2Z"
          fill={wanted ? "currentColor" : "none"}
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}
