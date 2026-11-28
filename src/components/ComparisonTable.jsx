const rows = [
  ['Fibre source', 'Banana plant parts', 'Hemp plant stem', 'Jute plant stem'],
  ['Typical colour', 'Cream, pale beige or brownish', 'Ivory, beige, grey or brown', 'Golden tan to brown'],
  ['Surface texture', 'Smooth to coarse; may be irregular', 'Linen-like grain; occasional slubs', 'Coarse and visibly fibrous'],
  ['Yarn appearance', 'Long strands or fibre bundles', 'Uneven sections or slubs', 'Coarse, uneven or hairy yarns'],
  ['Typical hand feel', 'Varies with processing', 'Crisp or firm; may be softened', 'Often rough and stiff when coarse'],
];

export default function ComparisonTable() {
  return (
    <div className="table-wrap">
      <table className="comparison-table">
        <thead><tr>{['Parameter', 'Banana', 'Hemp', 'Jute'].map((cell) => <th key={cell}>{cell}</th>)}</tr></thead>
        <tbody>{rows.map(([parameter, ...values]) => <tr key={parameter}><th scope="row">{parameter}</th>{values.map((value, index) => <td key={index}>{value}</td>)}</tr>)}</tbody>
      </table>
      <p className="footnote">Typical tendencies only. Processing and construction vary; these characteristics are not definitive identification rules.</p>
    </div>
  );
}
