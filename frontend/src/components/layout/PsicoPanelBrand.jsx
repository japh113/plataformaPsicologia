import React from 'react';

const brand = import.meta.env.BASE_URL + 'brand/psicopanel.svg';

export default function PsicoPanelBrand({ className = '' } = {}) {
  return <img src={brand} alt="PsicoPanel" width="180" height="37"
    className={'app-brand ' + className} />;
}
