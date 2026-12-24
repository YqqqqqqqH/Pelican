window.PV = async (type, o) => { G.garage.fleet.now(type, 0); const v = V.near(type, o.f || (v => v.speed > 1)) || V.near(type); return v ? V.view(v, o) : 'none'; };
