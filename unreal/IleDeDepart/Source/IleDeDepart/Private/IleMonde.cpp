#include "IleMonde.h"

// ---------- Tables (js/world.js : TILE_INFO, OBJ_INFO, RESOURCES) ----------

const FInfoTuile& InfoTuile(ETuile T)
{
	static const FInfoTuile Table[] = {
		{ TEXT("Eau toxique profonde"), FColor(52, 60, 38), true },
		{ TEXT("Eau toxique"),          FColor(77, 90, 44), true },
		{ TEXT("Plage de cendres"),     FColor(150, 144, 132), false },
		{ TEXT("Terre morte"),          FColor(128, 112, 74), false },
		{ TEXT("Forêt morte"),          FColor(98, 84, 60), false },
		{ TEXT("Gravats"),              FColor(120, 116, 108), false },
		{ TEXT("Montagne"),             FColor(84, 78, 72), true },
		{ TEXT("Route"),                FColor(58, 58, 62), false },
		{ TEXT("Trottoir"),             FColor(140, 136, 128), false },
		{ TEXT("Herbe"),                FColor(92, 110, 58), false },
	};
	const int32 I = FMath::Clamp(static_cast<int32>(T), 0, static_cast<int32>(ETuile::Nombre) - 1);
	return Table[I];
}

const FInfoObjet& InfoObjet(EObjet O)
{
	// Nom, PV, ressource, min, max, modèle, rayon de collision (cases ; hitbox du JS / 32 / 2)
	static const FInfoObjet Table[] = {
		{ TEXT(""),                   0, TEXT(""),       0, 0, TEXT(""),           0.f },
		{ TEXT("Arbre mort"),         3, TEXT("wood"),   2, 4, TEXT("tree"),       0.19f },
		{ TEXT("Tas de débris"),      3, TEXT("scrap"),  1, 3, TEXT("debris"),     0.34f },
		{ TEXT("Épave de voiture"),   6, TEXT("scrap"),  4, 7, TEXT("wreck"),      0.40f },
		{ TEXT("Mur en ruine"),       5, TEXT("scrap"),  2, 3, TEXT("ruin"),       0.50f },
		{ TEXT("Rocher"),             4, TEXT("stone"),  2, 4, TEXT("rock"),       0.33f },
		{ TEXT("Filon de fer"),       6, TEXT("metal"),  2, 3, TEXT("ore_iron"),   0.36f },
		{ TEXT("Filon d’argent"),     8, TEXT("silver"), 1, 3, TEXT("ore_silver"), 0.36f },
		{ TEXT("Filon d’or"),        10, TEXT("gold"),   1, 2, TEXT("ore_gold"),   0.36f },
		{ TEXT("Buisson"),            2, TEXT("leaves"), 2, 4, TEXT("bush"),       0.28f },
		{ TEXT("Coffre-fort"),        9, TEXT("silver"), 2, 4, TEXT("safe"),       0.31f },
		{ TEXT("Sapin"),              4, TEXT("wood"),   3, 5, TEXT("pine"),       0.19f },
		{ TEXT("Voiture abandonnée"), 7, TEXT("scrap"),  4, 8, TEXT("car"),        0.40f },
		{ TEXT("Barricade"),          4, TEXT("wood"),   2, 3, TEXT("barricade"),  0.40f },
		{ TEXT("Benne à ordures"),    5, TEXT("scrap"),  3, 5, TEXT("dumpster"),   0.36f },
		{ TEXT("Gros rocher"),        7, TEXT("stone"),  4, 7, TEXT("boulder"),    0.43f },
		{ TEXT("Roseaux"),            1, TEXT("leaves"), 2, 3, TEXT("reeds"),      0.f },
		{ TEXT("Tronc couché"),       3, TEXT("wood"),   3, 4, TEXT("log"),        0.36f },
		{ TEXT("Filon de cuivre"),    5, TEXT("copper"), 2, 4, TEXT("ore_copper"), 0.36f },
	};
	const int32 I = FMath::Clamp(static_cast<int32>(O), 0, static_cast<int32>(EObjet::Nombre) - 1);
	return Table[I];
}

FText NomRessource(const FString& Cle)
{
	static const TMap<FString, FString> Noms = {
		{ TEXT("wood"), TEXT("Bois") }, { TEXT("scrap"), TEXT("Ferraille") }, { TEXT("stone"), TEXT("Pierre") },
		{ TEXT("copper"), TEXT("Cuivre") }, { TEXT("metal"), TEXT("Métal") }, { TEXT("leaves"), TEXT("Feuilles") },
		{ TEXT("silver"), TEXT("Argent") }, { TEXT("gold"), TEXT("Or") }, { TEXT("meat"), TEXT("Viande") },
		{ TEXT("leather"), TEXT("Cuir") }, { TEXT("fish"), TEXT("Poisson") },
	};
	const FString* Nom = Noms.Find(Cle);
	return FText::FromString(Nom ? *Nom : Cle);
}

// ---------- Hasard (js/utils.js) ----------

namespace IleHasard
{
	double Hash2(int32 X, int32 Y, int32 Graine)
	{
		uint32 H = static_cast<uint32>(Graine) ^ (static_cast<uint32>(X) * 374761393u) ^ (static_cast<uint32>(Y) * 668265263u);
		H = (H ^ (H >> 13)) * 1274126177u;
		H ^= H >> 16;
		return H / 4294967296.0;
	}

	static double Lisse(double T) { return T * T * (3.0 - 2.0 * T); }

	double BruitValeur(double X, double Y, int32 Graine)
	{
		const double Xi = FMath::FloorToDouble(X), Yi = FMath::FloorToDouble(Y);
		const double Xf = X - Xi, Yf = Y - Yi;
		const int32 Ix = static_cast<int32>(Xi), Iy = static_cast<int32>(Yi);
		const double A = Hash2(Ix, Iy, Graine), B = Hash2(Ix + 1, Iy, Graine);
		const double C = Hash2(Ix, Iy + 1, Graine), D = Hash2(Ix + 1, Iy + 1, Graine);
		const double U = Lisse(Xf), V = Lisse(Yf);
		const double Haut = A + (B - A) * U, Bas = C + (D - C) * U;
		return Haut + (Bas - Haut) * V;
	}

	double Fbm(double X, double Y, int32 Graine, int32 Octaves)
	{
		double Somme = 0, Amp = 1, Freq = 1, Norme = 0;
		for (int32 I = 0; I < Octaves; I++)
		{
			Somme += BruitValeur(X * Freq, Y * Freq, Graine + I * 101) * Amp;
			Norme += Amp;
			Amp *= 0.5;
			Freq *= 2;
		}
		return Somme / Norme;
	}

	double FMulberry32::Suivant()
	{
		A += 0x6D2B79F5u;
		uint32 T = (A ^ (A >> 15)) * (1u | A);
		T = (T + ((T ^ (T >> 7)) * (61u | T))) ^ T;
		return (T ^ (T >> 14)) / 4294967296.0;
	}
}

double HauteurDepuisAltitude(double E)
{
	double H = (E - 0.265) * 8.0;
	if (E > 0.7) H += (E - 0.7) * 14.0;   // collines
	if (E > 0.8) H += (E - 0.8) * 30.0;   // montagnes
	return FMath::Max(H, -2.5);
}

// ---------- Génération (World.generate) ----------

FIleMonde::FIleMonde(int32 InW, int32 InH, int32 InGraine)
	: W(InW), H(InH), Graine(InGraine)
{
	Tuiles.SetNumZeroed(W * H);
	Altitude.SetNumZeroed(W * H);
	Coins.SetNumZeroed((W + 1) * (H + 1));
	Objets.SetNumZeroed(W * H);
	ObjetPv.SetNumZeroed(W * H);
	Detail.SetNumZeroed(W * H);
	Generer();
}

void FIleMonde::Generer()
{
	using namespace IleHasard;
	for (int32 Y = 0; Y < H; Y++)
	{
		for (int32 X = 0; X < W; X++)
		{
			const int32 I = Idx(X, Y);
			// Distance au centre : 0 au milieu, 1 au bord => forme d'île
			const double Nx = (static_cast<double>(X) / W - 0.5) * 2.0;
			const double Ny = (static_cast<double>(Y) / H - 0.5) * 2.0;
			const double D = FMath::Sqrt(Nx * Nx + Ny * Ny);

			const double E = Fbm(X / 30.0, Y / 30.0, Graine, 5) + 0.2 - 0.72 * D * D;
			const double Humidite = Fbm(X / 22.0, Y / 22.0, Graine + 999, 4);

			ETuile T;
			if (E < 0.12) T = ETuile::EauProfonde;
			else if (E < 0.24) T = ETuile::Eau;
			else if (E < 0.29) T = ETuile::Sable;
			else if (E > 0.80) T = ETuile::Montagne;
			else if (E > 0.70) T = ETuile::Gravats;
			else if (Humidite > 0.54) T = ETuile::Foret;
			else T = ETuile::Herbe;

			Tuiles[I] = static_cast<uint8>(T);
			Altitude[I] = static_cast<float>(E);
			Detail[I] = static_cast<float>(Hash2(X, Y, Graine + 7));
		}
	}

	// Objets
	for (int32 Y = 0; Y < H; Y++)
	{
		for (int32 X = 0; X < W; X++)
		{
			const ETuile T = static_cast<ETuile>(Tuiles[Idx(X, Y)]);
			const double R = Hash2(X, Y, Graine + 31);
			EObjet O = EObjet::Aucun;
			if (T == ETuile::Foret && R < 0.38) O = EObjet::Arbre;
			else if (T == ETuile::Herbe && R < 0.03) O = EObjet::Arbre;
			else if (T == ETuile::Herbe && R < 0.045) O = EObjet::Debris;
			else if (T == ETuile::Herbe && R < 0.05) O = EObjet::Epave;
			else if (T == ETuile::Gravats && R < 0.2) O = EObjet::Debris;
			else if (T == ETuile::Sable && R < 0.012) O = EObjet::Epave;   // épaves échouées
			else if (T == ETuile::Sable && R < 0.025) O = EObjet::Debris;
			PoserObjet(X, Y, O);
		}
	}

	PlacerRuines();
	PlacerRessources();
	CalculerCoins();
}

void FIleMonde::PlacerRessources()
{
	using namespace IleHasard;
	auto Pres = [this](int32 X, int32 Y, int32 R, TFunctionRef<bool(int32, int32)> Test)
	{
		for (int32 Yy = Y - R; Yy <= Y + R; Yy++)
			for (int32 Xx = X - R; Xx <= X + R; Xx++)
				if ((Xx != X || Yy != Y) && DansCarte(Xx, Yy) && Test(Xx, Yy)) return true;
		return false;
	};
	auto EstMontagne = [this](int32 X, int32 Y) { return Tuiles[Idx(X, Y)] == static_cast<uint8>(ETuile::Montagne); };
	auto EstEau = [this](int32 X, int32 Y) { return Tuiles[Idx(X, Y)] == static_cast<uint8>(ETuile::Eau); };
	auto CompterRuines = [this](int32 X, int32 Y)
	{
		int32 N = 0;
		for (int32 Yy = Y - 1; Yy <= Y + 1; Yy++)
			for (int32 Xx = X - 1; Xx <= X + 1; Xx++)
				if (Objet(Xx, Yy) == EObjet::Ruine) N++;
		return N;
	};

	int32 NbOr = 0;
	for (int32 Y = 1; Y < H - 1; Y++)
	{
		for (int32 X = 1; X < W - 1; X++)
		{
			const int32 I = Idx(X, Y);
			if (Objets[I]) continue;
			const ETuile T = static_cast<ETuile>(Tuiles[I]);
			const double R = Hash2(X, Y, Graine + 4242);
			EObjet O = EObjet::Aucun;
			if (T == ETuile::Gravats)
			{
				const bool bMontagne = Pres(X, Y, 1, EstMontagne);
				if (bMontagne && R < 0.06) O = EObjet::Or;
				else if (R < 0.09) O = EObjet::Rocher;
				else if (R < 0.14) O = EObjet::Cuivre;
				else if (R < 0.19) O = EObjet::Fer;
				else if (R < 0.215) O = EObjet::Argent;
			}
			else if (T == ETuile::Herbe)
			{
				if (R < 0.01) O = EObjet::Rocher;
				else if (R < 0.1 && Pres(X, Y, 2, EstEau)) O = EObjet::Buisson;        // la vie revient près de l'eau
				else if (R < 0.11 && CompterRuines(X, Y) >= 3) O = EObjet::CoffreFort;  // coffre dans une maison en ruine
				else if (R < 0.4 && CompterRuines(X, Y) >= 4) O = EObjet::CoffreFort;
			}
			else if (T == ETuile::Foret)
			{
				if (R < 0.025) O = EObjet::Buisson;
			}
			else if (T == ETuile::Sable)
			{
				if (R < 0.03 && Pres(X, Y, 1, EstEau)) O = EObjet::Buisson;
			}
			if (O == EObjet::Or) NbOr++;
			if (O != EObjet::Aucun) PoserObjet(X, Y, O);
		}
	}

	// Toujours un peu d'or, même sur une île sans montagne
	FMulberry32 Rng(Graine + 8888);
	for (int32 Essai = 0; NbOr < 8 && Essai < 4000; Essai++)
	{
		const int32 X = 2 + static_cast<int32>(FMath::FloorToDouble(Rng.Suivant() * (W - 4)));
		const int32 Y = 2 + static_cast<int32>(FMath::FloorToDouble(Rng.Suivant() * (H - 4)));
		const int32 I = Idx(X, Y);
		if (Objets[I] || Tuiles[I] != static_cast<uint8>(ETuile::Gravats)) continue;
		PoserObjet(X, Y, EObjet::Or);
		NbOr++;
	}
}

// Ruines de maisons : des murs effondrés en rectangle, avec des trous
void FIleMonde::PlacerRuines(int32 Max)
{
	IleHasard::FMulberry32 Rng(Graine + 555);
	int32 Posees = 0;
	for (int32 Essai = 0; Essai < 800 && Posees < Max; Essai++)
	{
		const int32 Rw = 3 + static_cast<int32>(FMath::FloorToDouble(Rng.Suivant() * 3));
		const int32 Rh = 3 + static_cast<int32>(FMath::FloorToDouble(Rng.Suivant() * 2));
		const int32 X0 = 2 + static_cast<int32>(FMath::FloorToDouble(Rng.Suivant() * (W - Rw - 4)));
		const int32 Y0 = 2 + static_cast<int32>(FMath::FloorToDouble(Rng.Suivant() * (H - Rh - 4)));

		bool bOk = true;
		for (int32 Y = Y0; Y < Y0 + Rh && bOk; Y++)
		{
			for (int32 X = X0; X < X0 + Rw; X++)
			{
				const ETuile T = static_cast<ETuile>(Tuiles[Idx(X, Y)]);
				if (InfoTuile(T).bSolide || T == ETuile::Sable || Objets[Idx(X, Y)] == static_cast<uint8>(EObjet::Ruine)) { bOk = false; break; }
			}
		}
		if (!bOk) continue;

		for (int32 Y = Y0; Y < Y0 + Rh; Y++)
		{
			for (int32 X = X0; X < X0 + Rw; X++)
			{
				const bool bBord = X == X0 || Y == Y0 || X == X0 + Rw - 1 || Y == Y0 + Rh - 1;
				EObjet O = EObjet::Aucun;
				if (bBord && Rng.Suivant() < 0.72) O = EObjet::Ruine;
				else if (!bBord && Rng.Suivant() < 0.3) O = EObjet::Debris;
				PoserObjet(X, Y, O);
			}
		}
		Posees++;
	}
}

// Hauteur de chaque coin = moyenne des cases qui le touchent (relief lisse)
void FIleMonde::CalculerCoins()
{
	const int32 W1 = W + 1;
	for (int32 Cy = 0; Cy <= H; Cy++)
	{
		for (int32 Cx = 0; Cx <= W; Cx++)
		{
			double Somme = 0;
			int32 N = 0;
			for (int32 Y = Cy - 1; Y <= Cy; Y++)
				for (int32 X = Cx - 1; X <= Cx; X++)
				{
					if (!DansCarte(X, Y)) continue;
					Somme += HauteurCase(Idx(X, Y));
					N++;
				}
			Coins[Cy * W1 + Cx] = static_cast<float>(Somme / N);
		}
	}
}

float FIleMonde::HauteurEn(float U, float V) const
{
	const int32 X = FMath::Clamp(FMath::FloorToInt(U), 0, W - 1);
	const int32 Z = FMath::Clamp(FMath::FloorToInt(V), 0, H - 1);
	const float Fx = FMath::Clamp(U - X, 0.f, 1.f), Fz = FMath::Clamp(V - Z, 0.f, 1.f);
	const int32 W1 = W + 1;
	const float Ha = Coins[Z * W1 + X], Hb = Coins[Z * W1 + X + 1];
	const float Hc = Coins[(Z + 1) * W1 + X], Hd = Coins[(Z + 1) * W1 + X + 1];
	// Même découpage en triangles que le maillage du sol (IleTerrain.cpp)
	if (Fx + Fz <= 1.f) return Ha + (Hb - Ha) * Fx + (Hc - Ha) * Fz;
	return Hd + (Hc - Hd) * (1.f - Fx) + (Hb - Hd) * (1.f - Fz);
}

void FIleMonde::PoserObjet(int32 X, int32 Y, EObjet O)
{
	const int32 I = Idx(X, Y);
	Objets[I] = static_cast<uint8>(O);
	ObjetPv[I] = O != EObjet::Aucun ? static_cast<uint8>(InfoObjet(O).Pv) : 0;
}

void FIleMonde::RetirerObjet(int32 X, int32 Y)
{
	if (!DansCarte(X, Y)) return;
	PoserObjet(X, Y, EObjet::Aucun);
}

void FIleMonde::Degager(int32 Cx, int32 Cy, int32 Rayon)
{
	const float Plat = FMath::Clamp(Altitude[Idx(Cx, Cy)], 0.36f, 0.6f);
	for (int32 Y = Cy - Rayon - 2; Y <= Cy + Rayon + 2; Y++)
	{
		for (int32 X = Cx - Rayon - 2; X <= Cx + Rayon + 2; X++)
		{
			if (!DansCarte(X, Y)) continue;
			const int32 I = Idx(X, Y);
			const float D = FMath::Sqrt(static_cast<float>((X - Cx) * (X - Cx) + (Y - Cy) * (Y - Cy)));
			if (D <= Rayon)
			{
				const float K = FMath::Clamp((D - (Rayon - 2)) / 2.f, 0.f, 1.f);   // plat au centre, fondu au bord
				Altitude[I] = FMath::Clamp(FMath::Lerp(Plat, Altitude[I], K), 0.3f, 0.69f);
				Tuiles[I] = static_cast<uint8>(ETuile::Herbe);
				PoserObjet(X, Y, EObjet::Aucun);
			}
			else if (D <= Rayon + 1.5f && InfoTuile(static_cast<ETuile>(Tuiles[I])).bSolide)
			{
				Altitude[I] = FMath::Clamp(Altitude[I], 0.3f, 0.69f);
				Tuiles[I] = static_cast<uint8>(ETuile::Sable);   // évite d'être enfermé
			}
		}
	}
	CalculerCoins();
}
